import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import type { DocumentMetadata } from "@/types/api";
import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ReaderWorkspace } from "../reader-workspace";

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
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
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
  vi.stubGlobal("matchMedia", () => ({ matches: true }));

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);

  expect(await screen.findByText("Question in conv-old")).toBeVisible();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

test("on a small screen, opens a cited passage with the chat closed", async () => {
  useChatHandlers();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));

  renderWithQueryClient(
    <ReaderWorkspace documentId="doc-1" initialLocation={{ kind: "pdf", page: 3 }} initialConversationId="conv-old" />,
  );

  const toggle = await screen.findByRole("button", { name: "Open chat — AI Chat" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);
  expect(await screen.findByText("Question in conv-old")).toBeVisible();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

test("on a small screen, Escape closes the chat", async () => {
  useChatHandlers();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);
  await screen.findByText("Question in conv-old");

  await userEvent.click(screen.getByRole("complementary", { name: "Document chat" }));
  await userEvent.keyboard("{Escape}");

  expect(screen.getByRole("button", { name: "Open chat — AI Chat" })).toHaveFocus();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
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

  await waitFor(() => expect(sentBody).toMatchObject({ question: "What is this?", document_id: "doc-1" }));
});
