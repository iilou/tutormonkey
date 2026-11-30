import { screen, within } from "@testing-library/react";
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

test("opens the chat on the conversation named in the URL", async () => {
  const conversations = [
    { id: "conv-new", document_id: "doc-1", title: "Newest", created_at: "2026-11-30T10:00:00Z" },
    { id: "conv-old", document_id: "doc-1", title: "Older", created_at: "2026-11-29T10:00:00Z" },
  ];
  server.use(
    http.get(`${API_URL}/documents/doc-1`, () => HttpResponse.json(makeDocument())),
    http.get(`${API_URL}/documents/doc-1/conversations`, () => HttpResponse.json(conversations)),
    http.get(`${API_URL}/models`, () => HttpResponse.json([])),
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

  renderWithQueryClient(<ReaderWorkspace documentId="doc-1" initialLocation={null} initialConversationId="conv-old" />);

  expect(await screen.findByText("Question in conv-old")).toBeInTheDocument();
  expect(screen.queryByText("Question in conv-new")).not.toBeInTheDocument();
});
