import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { DocumentMetadata } from "@/types/api";

import { ReaderWorkspace } from "../reader-workspace";

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/documents/doc-1",
  useRouter: () => router,
}));

vi.mock("@/features/auth/actions", () => ({ signOut: vi.fn() }));

vi.mock("@/features/reader/components/document-reader", () => ({
  DocumentReader: () => (
    <>
      <p>Reader margin</p>
      <div role="region" aria-label="Reader pages" tabIndex={0} data-reader-scroll />
    </>
  ),
}));

const screenListeners = new Set<() => void>();

function stubScreen(matches: boolean) {
  vi.stubGlobal("matchMedia", () => ({
    matches,
    addEventListener: (_type: string, listener: () => void) => screenListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => screenListeners.delete(listener),
  }));
  act(() => screenListeners.forEach((listener) => listener()));
}

beforeAll(() => import("../document-side-panel"));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  stubScreen(false);
  router.push.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

const course = makeCourse({
  id: "c1",
  name: "MAT2141",
  documents: [
    { id: "doc-1", display_name: "Notes 8", file_type: "pdf" },
    { id: "doc-2", display_name: "Notes 7", file_type: "pdf" },
  ],
});

function serveWorkspace(document: Partial<DocumentMetadata> = {}) {
  server.use(
    http.get(`${API_URL}/documents/doc-1`, () => HttpResponse.json(makeDocument(document))),
    http.get(`${API_URL}/courses`, () => HttpResponse.json([course])),
    http.get(`${API_URL}/conversations`, () =>
      HttpResponse.json([
        { id: "conv-1", title: "Chat", created_at: "2026-11-30T10:00:00Z", last_activity_at: "2026-11-30T10:00:00Z" },
      ]),
    ),
    http.get(`${API_URL}/models`, () =>
      HttpResponse.json([
        { id: "qwen3:4b", label: "Qwen", provider: "ollama", tier: "local", cost_level: "free", is_local: true },
      ]),
    ),
    http.get(`${API_URL}/conversations/:conversationId/messages`, () => HttpResponse.json([])),
  );
}

async function renderWorkspace(initialConversationId: string | null = null) {
  renderWithQueryClient(
    <ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId={initialConversationId} />,
  );
  return screen.findByRole("region", { name: "Reader pages" });
}

function shelfToggle() {
  return screen.getByRole("button", { name: /^(Open|Close) shelf$/ });
}

function chatToggle() {
  return screen.getByRole("button", { name: /^(Open|Close) chat$/ });
}

test("the document has focus after the page loads", async () => {
  serveWorkspace();
  const reader = await renderWorkspace();

  await waitFor(() => expect(reader).toHaveFocus());
});

test("the document doesn't take focus when the page opens on a chat", async () => {
  serveWorkspace();
  const reader = await renderWorkspace("conv-1");

  await screen.findByLabelText("Question");

  expect(reader).not.toHaveFocus();
});

test("u toggles the shelf and keeps focus on the document", async () => {
  serveWorkspace();
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.keyboard("u");
  expect(shelfToggle()).toHaveAttribute("aria-expanded", "true");
  expect(reader).toHaveFocus();

  await userEvent.keyboard("u");
  expect(shelfToggle()).toHaveAttribute("aria-expanded", "false");
});

test("i opens the chat and focuses the question box", async () => {
  serveWorkspace();
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.keyboard("i");

  expect(chatToggle()).toHaveAttribute("aria-expanded", "true");
  await waitFor(() => expect(screen.getByLabelText("Question")).toHaveFocus());
});

test("hotkeys do nothing while typing in the chat", async () => {
  serveWorkspace();
  await renderWorkspace("conv-1");
  const question = await screen.findByLabelText("Question");

  await userEvent.type(question, "u");

  expect(question).toHaveValue("u");
  expect(shelfToggle()).toHaveAttribute("aria-expanded", "false");
});

test("ctrl+shift+e focuses the document from the chat and keeps panels open on wide screens", async () => {
  serveWorkspace();
  const reader = await renderWorkspace("conv-1");
  const question = await screen.findByLabelText("Question");
  question.focus();

  await userEvent.keyboard("{Control>}{Shift>}e{/Shift}{/Control}");

  expect(reader).toHaveFocus();
  expect(chatToggle()).toHaveAttribute("aria-expanded", "true");
});

test("ctrl+shift+e closes the panels on small screens", async () => {
  serveWorkspace();
  stubScreen(true);
  const reader = await renderWorkspace();
  await userEvent.click(chatToggle());
  expect(chatToggle()).toHaveAttribute("aria-expanded", "true");

  await userEvent.keyboard("{Control>}{Shift>}e{/Shift}{/Control}");

  expect(chatToggle()).toHaveAttribute("aria-expanded", "false");
  expect(shelfToggle()).toHaveAttribute("aria-expanded", "false");
  expect(reader).toHaveFocus();
});

test("ctrl+period opens the next document of the course", async () => {
  serveWorkspace();
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.keyboard("{Control>}.{/Control}");

  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/documents/doc-2"));
});

test("ctrl+period twice quickly navigates once", async () => {
  serveWorkspace();
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.keyboard("{Control>}..{/Control}");

  await waitFor(() => expect(router.push).toHaveBeenCalled());
  expect(router.push).toHaveBeenCalledOnce();
});

test("ctrl+comma on the first document of the course does nothing", async () => {
  serveWorkspace();
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.keyboard("{Control>},{/Control}");

  expect(router.push).not.toHaveBeenCalled();
});

test("ctrl+arrows do nothing when the document is in no course", async () => {
  serveWorkspace();
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([])));
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.keyboard("{Control>}.{/Control}");

  expect(router.push).not.toHaveBeenCalled();
});

test("ctrl+arrows do nothing before the courses load", async () => {
  serveWorkspace();
  server.use(
    http.get(`${API_URL}/courses`, async () => {
      await delay("infinite");
      return HttpResponse.json([]);
    }),
  );
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.keyboard("{Control>}.{/Control}");

  expect(router.push).not.toHaveBeenCalled();
});

test("on a small screen, i focuses the question box again after the chat was closed", async () => {
  serveWorkspace();
  stubScreen(true);
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());
  await userEvent.keyboard("i");
  await waitFor(() => expect(screen.getByLabelText("Question")).toHaveFocus());
  await userEvent.keyboard("{Escape}");
  expect(chatToggle()).toHaveAttribute("aria-expanded", "false");
  await userEvent.keyboard("{Control>}{Shift>}e{/Shift}{/Control}");

  await userEvent.keyboard("i");

  await waitFor(() => expect(screen.getByLabelText("Question")).toHaveFocus());
});

test("with no conversations, i still lets the user switch to Notes", async () => {
  serveWorkspace();
  server.use(http.get(`${API_URL}/conversations`, () => HttpResponse.json([])));
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());
  await userEvent.keyboard("i");
  await screen.findByText("No chats yet.");

  await userEvent.click(screen.getByRole("tab", { name: /notes/i }));

  expect(screen.getByRole("tab", { name: /notes/i })).toHaveAttribute("aria-selected", "true");
});

test("clicking the reader column outside the page keeps hotkeys working", async () => {
  serveWorkspace();
  const reader = await renderWorkspace();
  await waitFor(() => expect(reader).toHaveFocus());

  await userEvent.click(screen.getByText("Reader margin"));
  expect(reader).toHaveFocus();

  await userEvent.keyboard("u");
  expect(shelfToggle()).toHaveAttribute("aria-expanded", "true");
});
