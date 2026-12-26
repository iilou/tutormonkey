import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import type { DocumentMetadata } from "@/types/api";
import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ReaderWorkspace } from "../reader-workspace";

vi.mock("next/navigation", () => ({
  usePathname: () => "/documents/doc-1",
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

test("shows the index status in the header while a document is indexing", async () => {
  renderWorkspace(makeDocument({ index_status: "processing" }));

  const status = await screen.findByText("Indexing");

  expect(screen.getByRole("banner")).toContainElement(status);
});

test("shows no index status for a document that is ready", async () => {
  renderWorkspace(makeDocument());

  await screen.findByRole("button", { name: "Open chat" });

  expect(within(screen.getByRole("banner")).queryByText(/index/i)).not.toBeInTheDocument();
});

test("a missing document offers a way back to the library", async () => {
  server.use(
    http.get(`${API_URL}/documents/doc-1`, () => HttpResponse.json({ detail: "Document not found." }, { status: 404 })),
  );
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect(await screen.findByRole("heading", { name: "Document not found" })).toBeInTheDocument();
  expect(within(screen.getByRole("main")).getByRole("link", { name: "Back to library" })).toHaveAttribute("href", "/library");
});

test("offers to retry failed indexing from the header", async () => {
  renderWorkspace(makeDocument({ index_status: "failed", index_error: "No text could be found in this file." }));

  await screen.findByText("Indexing failed");

  const header = within(screen.getByRole("banner"));
  expect(header.getByText("No text could be found in this file.")).toBeInTheDocument();
  expect(header.getByRole("button", { name: "Reindex" })).toBeInTheDocument();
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
          annotation: null,
          has_quiz: false,
          is_quiz_intro: false,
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

  const toggle = await screen.findByRole("button", { name: "Open chat" });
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

  expect(screen.getByRole("button", { name: "Open chat" })).toHaveFocus();
  stubScreen(false);
});

test("opens the most recently active conversation by default", async () => {
  useChatHandlers();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open chat" }));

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
  await userEvent.click(await screen.findByRole("button", { name: "Open chat" }));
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

test("opens the shelf with the document's course", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  const toggle = await screen.findByRole("button", { name: "Open shelf" });
  await userEvent.click(toggle);

  const shelf = within(screen.getByRole("complementary", { name: "Shelf" }));
  expect(await shelf.findByText("MAT2141")).toBeInTheDocument();
  expect(shelf.getByRole("link", { name: "Notes 8" })).toHaveAttribute("href", "/documents/doc-2");
  expect(screen.getByRole("button", { name: "Close shelf" })).toHaveAttribute("aria-expanded", "true");
});

test("on a large screen, keeps the shelf open on the next document", async () => {
  useShelfHandlers();
  const first = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open shelf" }));
  first.unmount();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect(await screen.findByRole("button", { name: "Close shelf" })).toBeInTheDocument();
});

test("on a large screen, keeps the chat open on the next document", async () => {
  useShelfHandlers();
  const first = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await userEvent.click(await screen.findByRole("button", { name: "Open chat" }));
  first.unmount();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect(await screen.findByRole("button", { name: "Close chat" })).toBeInTheDocument();
  expect(await screen.findByText("Question in conv-new")).toBeInTheDocument();
});

test("keeps the shelf showing while the next document loads", async () => {
  useShelfHandlers();
  server.use(http.get(`${API_URL}/documents/doc-1`, () => delay("infinite")));
  window.sessionStorage.setItem("tutormonkey:shelf-open", "true");

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect(screen.getByText("Loading document…")).toBeInTheDocument();
  const shelf = within(screen.getByRole("complementary", { name: "Shelf" }));
  expect(shelf.getByRole("button", { name: "Close shelf panel" })).toBeInTheDocument();
  expect(await shelf.findByText("MAT2141")).toBeInTheDocument();
});

test("keeps the shelf's scroll position on the next document", async () => {
  useShelfHandlers();
  window.sessionStorage.setItem("tutormonkey:shelf-open", "true");
  const first = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  const shelf = await screen.findByRole("tabpanel", { name: "Shelf" });
  shelf.scrollTop = 320;
  fireEvent.scroll(shelf);
  first.unmount();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect((await screen.findByRole("tabpanel", { name: "Shelf" })).scrollTop).toBe(320);
});

test("on a small screen, the shelf and the chat replace each other", async () => {
  useShelfHandlers();
  stubScreen(true);
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");

  await userEvent.click(screen.getByRole("button", { name: "Open shelf" }));
  expect(screen.getByRole("button", { name: "Open chat" })).toHaveAttribute("aria-expanded", "false");

  await userEvent.click(screen.getByRole("button", { name: "Open chat" }));
  expect(screen.getByRole("button", { name: "Open shelf" })).toHaveAttribute("aria-expanded", "false");
  stubScreen(false);
});

test("on a small screen, closes the shelf when opening another document", async () => {
  useShelfHandlers();
  window.sessionStorage.setItem("tutormonkey:shelf-open", "true");
  stubScreen(true);

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  expect(await screen.findByRole("button", { name: "Open shelf" })).toHaveAttribute("aria-expanded", "false");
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

test("a course chat link opens the chat with that course as its scope", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialChatCourseId="course-1" />);

  expect(await screen.findByRole("button", { name: "Close chat" })).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Scope: MAT2141" })).toBeInTheDocument();
});

test("when the shelf covers the chat, the chat button shows it closed and brings it back", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");
  await userEvent.click(screen.getByRole("button", { name: "Open shelf" }));

  stubScreen(true);

  const chatToggle = screen.getByRole("button", { name: "Open chat" });
  expect(chatToggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(chatToggle);
  expect(screen.getByRole("button", { name: "Open shelf" })).toHaveAttribute("aria-expanded", "false");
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

test("an annotation draft survives switching to the chat and back", async () => {
  useChatHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");
  await userEvent.click(screen.getByRole("tab", { name: /annotations/i }));
  await userEvent.click(await screen.findByRole("button", { name: "Add annotation" }));
  await userEvent.type(screen.getByLabelText("Text"), "Half a thought");

  await userEvent.click(screen.getByRole("tab", { name: /chat/i }));
  expect(screen.getByLabelText("Text")).not.toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: /annotations/i }));

  expect(screen.getByLabelText("Text")).toHaveValue("Half a thought");
});

test.each([
  [true, "Open chat"],
  [false, "Close chat"],
])("a page heading shows the page (small screen: %s)", async (isSmall, toggleName) => {
  useChatHandlers();
  stubScreen(isSmall);
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");
  await userEvent.click(screen.getByRole("tab", { name: /annotations/i }));

  await userEvent.click(await screen.findByRole("button", { name: "Go to page 2" }));

  expect(screen.getByRole("button", { name: toggleName })).toBeInTheDocument();
  stubScreen(false);
});
