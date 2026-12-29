import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { type Ref, useImperativeHandle } from "react";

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

const goToLocation = vi.fn();

vi.mock("@/features/reader/components/document-reader", () => ({
  DocumentReader: ({ ref }: { ref: Ref<{ goToLocation: typeof goToLocation }> }) => {
    useImperativeHandle(ref, () => ({ goToLocation }));
    return null;
  },
}));

beforeAll(() => import("../document-side-panel"));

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

test("asks for the file link while the document is still loading", async () => {
  const askedForLink = vi.fn();
  server.use(
    http.get(`${API_URL}/documents/doc-1`, () => delay("infinite")),
    http.get(`${API_URL}/documents/doc-1/content-url`, () => {
      askedForLink();
      return HttpResponse.json({ content_url: "https://files.example.com/doc-1" });
    }),
  );
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  await waitFor(() => expect(askedForLink).toHaveBeenCalledOnce());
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
          note: null,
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
    expect(sentBody).toMatchObject({ question: "What is this?", document_id: "doc-1", scope: "course" }),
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

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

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

test("sends the chosen chat scope", async () => {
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

  await userEvent.click(screen.getByRole("button", { name: "Scope: Course" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: /Global/ }));
  await userEvent.type(screen.getByPlaceholderText("Ask about this document…"), "Hi");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));

  await waitFor(() => expect(sentBody).toMatchObject({ question: "Hi", scope: "global" }));
  expect(sentBody).not.toHaveProperty("course_id");
});

test("a course chat link opens the chat", async () => {
  useShelfHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} opensChat />);

  await screen.findByText("Question in conv-new");
  expect(screen.getByRole("button", { name: "Close chat" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Scope: Course" })).toBeInTheDocument();
});

test("chat starts on this document only when it is in Unsorted", async () => {
  useChatHandlers();
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([{ ...shelfCourse, is_unsorted: true }])));
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} opensChat />);

  await screen.findByText("Question in conv-new");
  expect(await screen.findByRole("button", { name: "Scope: Self" })).toBeInTheDocument();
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

test("a note draft survives switching to the chat and back", async () => {
  useChatHandlers();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");
  await userEvent.click(screen.getByRole("tab", { name: /notes/i }));
  await userEvent.click(await screen.findByRole("button", { name: "New section" }));
  await userEvent.type(screen.getByLabelText("Text"), "Half a thought");

  await userEvent.click(screen.getByRole("tab", { name: /chat/i }));
  expect(screen.getByLabelText("Text")).not.toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: /notes/i }));

  expect(screen.getByLabelText("Text")).toHaveValue("Half a thought");
});

function setReaderSize(width: number, height: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
}

async function openNotesPanel() {
  const view = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} opensChat />);
  await userEvent.click(await screen.findByRole("tab", { name: /^Notes/ }));
  await screen.findByRole("list", { name: "Outline" });
  return view;
}

function floatingNotes() {
  return screen.getByRole("region", { name: "Floating notes" });
}

test("notes float over the reader and keep a half-written note both ways", async () => {
  useChatHandlers();
  setReaderSize(900, 700);
  await openNotesPanel();
  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  await userEvent.type(screen.getByLabelText("Text"), "Half a thought");

  await userEvent.click(screen.getByRole("tab", { name: "Faded" }));

  expect(within(floatingNotes()).getByLabelText("Text")).toHaveValue("Half a thought");
  expect(floatingNotes()).toHaveClass("opacity-40", "hover:opacity-100", "has-focus-visible:opacity-100");
  expect(screen.queryByRole("tab", { name: /^Notes/ })).not.toBeInTheDocument();
  await screen.findByText("Question in conv-new");

  await userEvent.click(screen.getByRole("tab", { name: "Solid" }));
  expect(floatingNotes()).not.toHaveClass("opacity-40");

  await userEvent.click(screen.getByRole("button", { name: "Close chat" }));
  expect(floatingNotes()).toBeVisible();

  await userEvent.click(screen.getByRole("tab", { name: "Panel" }));
  expect(screen.queryByRole("region", { name: "Floating notes" })).not.toBeInTheDocument();
  expect(screen.getByRole("tab", { name: /^Notes/ })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByLabelText("Text")).toHaveValue("Half a thought");
  expect(screen.getByLabelText("Text")).toBeVisible();
});

test("the notes window moves and resizes with the arrow keys, and stays put on the next document", async () => {
  useChatHandlers();
  setReaderSize(900, 700);
  window.localStorage.setItem(
    "tutormonkey:notes-window",
    JSON.stringify({ view: "solid", box: { x: 100, y: 100, width: 360, height: 300 } }),
  );
  const first = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);

  const move = await screen.findByRole("button", { name: "Move notes" });
  fireEvent.keyDown(move, { key: "ArrowRight" });
  fireEvent.keyDown(move, { key: "ArrowUp", shiftKey: true });
  expect(floatingNotes()).toHaveStyle({ left: "120px", top: "20px" });
  fireEvent.keyDown(screen.getByRole("button", { name: "Resize notes from the right" }), { key: "ArrowDown" });
  expect(floatingNotes()).toHaveStyle({ width: "360px", height: "320px" });
  first.unmount();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await screen.findByRole("button", { name: "Move notes" });
  expect(floatingNotes()).toHaveStyle({ left: "120px", top: "20px", height: "320px" });
});

test.each(["Faded", "Solid"])("on a small screen, %s closes the panel and floats the notes over the reader", async (view) => {
  useChatHandlers();
  setReaderSize(375, 700);
  window.localStorage.removeItem("tutormonkey:notes-window");
  stubScreen(true);
  const first = await openNotesPanel();

  await userEvent.click(screen.getByRole("tab", { name: view }));
  expect(floatingNotes()).toBeVisible();
  expect(floatingNotes()).toHaveStyle({ left: "8px", width: "359px" });
  expect(screen.queryByRole("complementary", { name: "Document chat" })).not.toBeInTheDocument();

  first.unmount();
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  await screen.findByRole("list", { name: "Outline" });
  expect(screen.queryByRole("complementary", { name: "Document chat" })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("tab", { name: "Panel" }));
  expect(screen.queryByRole("region", { name: "Floating notes" })).not.toBeInTheDocument();
  expect(screen.getByRole("complementary", { name: "Document chat" })).toBeVisible();
  expect(screen.getByRole("list", { name: "Outline" })).toBeVisible();
  stubScreen(false);
});

test("on a small screen, Full covers the reader and Panel brings the side panel back", async () => {
  useChatHandlers();
  setReaderSize(375, 700);
  window.localStorage.removeItem("tutormonkey:notes-window");
  stubScreen(true);
  await openNotesPanel();

  await userEvent.click(screen.getByRole("tab", { name: "Full" }));
  expect(screen.getByRole("region", { name: "Full notes" })).toBeVisible();
  expect(screen.queryByRole("complementary", { name: "Document chat" })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("tab", { name: "Panel" }));
  expect(screen.getByRole("complementary", { name: "Document chat" })).toBeVisible();
  stubScreen(false);
});

test("touching faded notes makes them solid until the reader is touched", async () => {
  useChatHandlers();
  setReaderSize(375, 700);
  window.localStorage.removeItem("tutormonkey:notes-window");
  await openNotesPanel();
  await userEvent.click(screen.getByRole("tab", { name: "Faded" }));
  expect(floatingNotes()).toHaveClass("opacity-40");

  fireEvent.pointerDown(floatingNotes(), { pointerType: "touch" });
  expect(floatingNotes()).not.toHaveClass("opacity-40");

  fireEvent.pointerDown(document.body, { pointerType: "touch" });
  expect(floatingNotes()).toHaveClass("opacity-40");
});

test.each(["not json", '{"view":"sideways"}', '{"view":"solid","box":{"x":null}}'])(
  "ignores a broken saved notes view: %s",
  async (saved) => {
    useChatHandlers();
    window.localStorage.setItem("tutormonkey:notes-window", saved);
    await openNotesPanel();

    expect(screen.getByRole("tab", { name: "Panel" })).toHaveAttribute("aria-selected", "true");
  },
);

test("Full covers the reader until a page link is followed", async () => {
  useChatHandlers();
  setReaderSize(900, 700);
  window.localStorage.removeItem("tutormonkey:notes-window");
  await openNotesPanel();

  await userEvent.click(screen.getByRole("tab", { name: "Full" }));

  const full = screen.getByRole("region", { name: "Full notes" });
  expect(within(full).getByRole("heading", { name: "Cell energy" })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: /^Notes/ })).not.toBeInTheDocument();

  await userEvent.click(within(full).getByRole("link", { name: "[S1] Biology notes.pdf · P2" }));

  expect(screen.queryByRole("region", { name: "Full notes" })).not.toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Panel" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: /^Notes/ })).toHaveAttribute("aria-selected", "true");
});

test("a page link to the open document keeps a half-written section", async () => {
  useChatHandlers();
  window.history.replaceState(null, "", "/documents/doc-1");
  await openNotesPanel();
  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  await userEvent.type(screen.getByLabelText("Text"), "Half a thought");

  await userEvent.click(screen.getByRole("link", { name: "[S1] Biology notes.pdf · P2" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Text")).toHaveValue("Half a thought");
});

test("Notes stays open on the next document, unless a chat was asked for", async () => {
  useChatHandlers();
  window.sessionStorage.setItem("tutormonkey:document-tool", "Notes");
  window.sessionStorage.setItem("tutormonkey:chat-open", "true");
  const first = renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} />);
  expect(await screen.findByRole("tab", { name: /^Notes/ })).toHaveAttribute("aria-selected", "true");
  first.unmount();

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  expect(await screen.findByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
});

function serveCitedReply(documentId: string) {
  server.use(
    http.get(`${API_URL}/conversations/:conversationId/messages`, () =>
      HttpResponse.json([
        {
          id: "reply-1",
          role: "assistant",
          content: "Cells make energy [[S1]].",
          status: "completed",
          model: "qwen3:4b",
          scope: "course",
          citations: [
            {
              source_id: "S1",
              document_id: documentId,
              display_name: "Biology notes.pdf",
              location: { kind: "pdf", page: 12 },
              available: true,
            },
          ],
          note: null,
          has_quiz: false,
          is_quiz_intro: false,
          created_at: "2026-11-29T10:00:00Z",
        },
      ]),
    ),
  );
}

test.each([
  ["the open document moves the reader and keeps the drafted question", "doc-1", 1],
  ["another document is left to open as a link", "doc-2", 0],
])("a chat citation of %s", async (_, documentId, moves) => {
  useChatHandlers();
  serveCitedReply(documentId);
  goToLocation.mockClear();
  window.history.replaceState(null, "", "/documents/doc-1");
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} opensChat />);
  const citation = await screen.findByRole("link", { name: "[S1] Biology notes.pdf · P12" });
  const question = screen.getByPlaceholderText("Ask about this document…");
  await userEvent.type(question, "Half a question");
  const wasLeftToTheBrowser = vi.fn((event: Event) => event.preventDefault());
  citation.addEventListener("click", (event) => {
    if (!event.defaultPrevented) {
      wasLeftToTheBrowser(event);
    }
  });

  await userEvent.click(citation);

  expect(goToLocation).toHaveBeenCalledTimes(moves);
  expect(wasLeftToTheBrowser).toHaveBeenCalledTimes(1 - moves);
  expect(question).toHaveValue("Half a question");
  if (moves > 0) {
    expect(goToLocation).toHaveBeenCalledWith({ kind: "pdf", page: 12 });
  }
});
