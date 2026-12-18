import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { DocumentMetadata } from "@/types/api";
import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ReaderWorkspace } from "../reader-workspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/features/auth/actions", () => ({ signOut: vi.fn() }));

vi.mock("@/features/reader/components/document-reader", () => ({
  DocumentReader: () => null,
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  stubScreen(false);
});

afterAll(() => vi.unstubAllGlobals());

function renderWorkspace(document: DocumentMetadata) {
  server.use(http.get(`${API_URL}/documents/doc-1`, () => HttpResponse.json(document)));
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
}

test("shows the index status in the header", async () => {
  renderWorkspace(makeDocument());

  const status = await screen.findByText("Index ready");

  expect(screen.getByRole("banner")).toContainElement(status);
});

test("offers to retry failed indexing from the header", async () => {
  renderWorkspace(makeDocument({ index_status: "failed", index_error: "No text could be found in this file." }));

  await screen.findByText("Indexing failed");

  const header = within(screen.getByRole("banner"));
  expect(header.getByText("No text could be found in this file.")).toBeInTheDocument();
  expect(header.getByRole("button", { name: "Retry indexing" })).toBeInTheDocument();
});

const conversations = [
  {
    id: "conv-new",
    title: "Newest",
    created_at: "2026-11-30T10:00:00Z",
    last_activity_at: "2026-11-30T10:00:00Z",
  },
  {
    id: "conv-old",
    title: "Older",
    created_at: "2026-11-29T10:00:00Z",
    last_activity_at: "2026-11-29T10:00:00Z",
  },
];

function useChatHandlers() {
  server.use(
    http.get(`${API_URL}/documents/doc-1`, () => HttpResponse.json(makeDocument())),
    http.get(`${API_URL}/conversations`, () => HttpResponse.json(conversations)),
    http.get(`${API_URL}/models`, () =>
      HttpResponse.json([{ id: "qwen3:4b", label: "Qwen", provider: "ollama", tier: "local", is_local: true }]),
    ),
    http.get(`${API_URL}/conversations/:conversationId/messages`, ({ params }) =>
      HttpResponse.json([
        {
          id: `question-${params.conversationId}`,
          role: "user",
          content: `Question in ${params.conversationId}`,
          status: "completed",
          model: null,
          scope: null,
          citations: [],
          created_at: "2026-11-29T10:00:00Z",
        },
      ]),
    ),
  );
}

test("opens the chat on the conversation named in the URL", async () => {
  useChatHandlers();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);

  expect(await screen.findByText("Question in conv-old")).toBeInTheDocument();
  expect(screen.queryByText("Question in conv-new")).not.toBeInTheDocument();
});

test("on a small screen, opens a conversation link with the chat showing", async () => {
  useChatHandlers();
  stubScreen(true);

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);

  expect(await screen.findByText("Question in conv-old")).toBeVisible();
  stubScreen(false);
});

test("on a small screen, opens a cited passage with the chat closed", async () => {
  useChatHandlers();
  stubScreen(true);

  renderWithQueryClient(
    <ReaderWorkspace documentId="doc-1" initialLocation={{ kind: "pdf", page: 3 }} initialConversationId="conv-old" />,
  );

  const toggle = await screen.findByRole("button", { name: "Open chat — AI Chat" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);
  expect(await screen.findByText("Question in conv-old")).toBeVisible();
  stubScreen(false);
});

test("on a small screen, Escape closes the chat", async () => {
  useChatHandlers();
  stubScreen(true);
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");

  await userEvent.click(screen.getByRole("complementary", { name: "Document chat" }));
  await userEvent.keyboard("{Escape}");

  expect(screen.getByRole("button", { name: "Open chat — AI Chat" })).toHaveFocus();
  stubScreen(false);
});

test("opens the most recently active conversation by default", async () => {
  useChatHandlers();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open chat — AI Chat" }));

  expect(await screen.findByText("Question in conv-new")).toBeInTheDocument();
});

test("sends the open document with each question", async () => {
  useChatHandlers();
  let sentBody: unknown = null;
  server.use(
    http.post(`${API_URL}/conversations/:conversationId/messages/stream`, async ({ request }) => {
      sentBody = await request.json();
      return new HttpResponse("", { headers: { "Content-Type": "text/event-stream" } });
    }),
  );
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open chat — AI Chat" }));
  await screen.findByText("Question in conv-new");

  await userEvent.type(screen.getByPlaceholderText("Ask about this document…"), "What is this?");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));

  await waitFor(() =>
    expect(sentBody).toMatchObject({ question: "What is this?", document_id: "doc-1", scope: "global" }),
  );
});

const shelfCourse = makeCourse({
  id: "course-1",
  name: "MAT2141",
  documents: [
    { id: "doc-1", display_name: "Biology notes.pdf", file_type: "pdf" },
    { id: "doc-2", display_name: "Notes 8", file_type: "pdf" },
  ],
});

function useShelfHandlers() {
  useChatHandlers();
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([shelfCourse])));
}

afterEach(() => window.sessionStorage.clear());

test("puts the Shelf button directly before AI Chat", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  const chatToggle = await screen.findByRole("button", { name: "Open chat — AI Chat" });

  expect(chatToggle.previousElementSibling).toHaveAccessibleName("Open shelf — Shelf");
});

test("puts the profile menu directly after AI Chat", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  const chatToggle = await screen.findByRole("button", { name: "Open chat — AI Chat" });

  await vi.waitFor(() => expect(chatToggle.nextElementSibling).toHaveAccessibleName("Profile, ada"));
  expect(chatToggle.nextElementSibling).toHaveAttribute("aria-haspopup", "menu");
});

test("opens the shelf with the document's courses", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  const toggle = await screen.findByRole("button", { name: "Open shelf — Shelf" });
  await userEvent.click(toggle);

  const shelf = within(screen.getByRole("complementary", { name: "Shelf" }));
  expect(await shelf.findByText("MAT2141")).toBeInTheDocument();
  expect(shelf.getByRole("link", { name: "Notes 8" })).toHaveAttribute("href", "/documents/doc-2");
  expect(screen.getByRole("button", { name: "Close shelf — Shelf" })).toHaveAttribute("aria-expanded", "true");
});

test("on a large screen, keeps the shelf open on the next document", async () => {
  useShelfHandlers();
  const first = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open shelf — Shelf" }));
  first.unmount();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect(await screen.findByRole("button", { name: "Close shelf — Shelf" })).toBeInTheDocument();
});

test("keeps the shelf's scroll position on the next document", async () => {
  useShelfHandlers();
  window.sessionStorage.setItem("tutormonkey:shelf-open", "true");
  const first = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  const shelf = await screen.findByRole("tabpanel", { name: /Shelf/ });
  shelf.scrollTop = 320;
  fireEvent.scroll(shelf);
  first.unmount();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect((await screen.findByRole("tabpanel", { name: /Shelf/ })).scrollTop).toBe(320);
});

test("on a small screen, the shelf and the chat replace each other", async () => {
  useShelfHandlers();
  stubScreen(true);
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");

  await userEvent.click(screen.getByRole("button", { name: "Open shelf — Shelf" }));
  expect(screen.getByRole("button", { name: "Open chat — AI Chat" })).toHaveAttribute("aria-expanded", "false");

  await userEvent.click(screen.getByRole("button", { name: "Open chat — AI Chat" }));
  expect(screen.getByRole("button", { name: "Open shelf — Shelf" })).toHaveAttribute("aria-expanded", "false");
  stubScreen(false);
});

test("on a small screen, closes the shelf when opening another document", async () => {
  useShelfHandlers();
  window.sessionStorage.setItem("tutormonkey:shelf-open", "true");
  stubScreen(true);

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect(await screen.findByRole("button", { name: "Open shelf — Shelf" })).toHaveAttribute("aria-expanded", "false");
  stubScreen(false);
});

test("sends the chosen course as the chat scope", async () => {
  useShelfHandlers();
  let sentBody: Record<string, unknown> = {};
  server.use(
    http.post(`${API_URL}/conversations/:conversationId/messages/stream`, async ({ request }) => {
      sentBody = (await request.json()) as Record<string, unknown>;
      return new HttpResponse("", { headers: { "Content-Type": "text/event-stream" } });
    }),
  );
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-new" />);
  await screen.findByText("Question in conv-new");

  await userEvent.click(screen.getByRole("button", { name: "Scope: Global" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: /MAT2141/ }));
  await userEvent.type(screen.getByPlaceholderText("Ask about this document…"), "Hi");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));

  await waitFor(() => expect(sentBody).toMatchObject({ question: "Hi", scope: "course", course_id: "course-1" }));
});

test("when the shelf covers the chat, the chat button shows it closed and brings it back", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");
  await userEvent.click(screen.getByRole("button", { name: "Open shelf — Shelf" }));

  stubScreen(true);

  const chatToggle = screen.getByRole("button", { name: "Open chat — AI Chat" });
  expect(chatToggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(chatToggle);
  expect(screen.getByRole("button", { name: "Open shelf — Shelf" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByText("Question in conv-old")).toBeVisible();
  stubScreen(false);
});

const screenListeners = new Set<() => void>();

function stubScreen(matches: boolean) {
  vi.stubGlobal("matchMedia", () => ({
    matches,
    addEventListener: (_type: string, listener: () => void) => screenListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => screenListeners.delete(listener),
  }));
  act(() => screenListeners.forEach((listener) => listener()));
}

test("pinning a course saves it and shows it pinned", async () => {
  useShelfHandlers();
  const savedBodies: unknown[] = [];
  server.use(
    http.put(`${API_URL}/documents/doc-1/current-course`, async ({ request }) => {
      savedBodies.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open shelf — Shelf" }));
  const shelf = within(screen.getByRole("complementary", { name: "Shelf" }));

  await userEvent.click(await shelf.findByRole("button", { name: "Set as current course" }));

  expect(await shelf.findByRole("button", { name: "Unset current course" })).toHaveAttribute("aria-pressed", "true");
  expect(savedBodies).toEqual([{ course_id: shelfCourse.id }]);
});

test("a failed pin save puts the pin back and says so", async () => {
  useShelfHandlers();
  server.use(
    http.put(`${API_URL}/documents/doc-1/current-course`, () => HttpResponse.json({ detail: "Nope." }, { status: 500 })),
  );
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open shelf — Shelf" }));
  const shelf = within(screen.getByRole("complementary", { name: "Shelf" }));

  await userEvent.click(await shelf.findByRole("button", { name: "Set as current course" }));

  expect(await shelf.findByText("Couldn’t save the current course.")).toBeInTheDocument();
  expect(shelf.getByRole("button", { name: "Set as current course" })).toHaveAttribute("aria-pressed", "false");
});
