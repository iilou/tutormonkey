import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";

import { ChatPanel } from "../components/chat-panel";
import { useActiveConversation } from "../hooks/use-active-conversation";
import type { ChatReader } from "../hooks/use-composer";

function Panel({ request }: { request: number }) {
  const conversation = useActiveConversation(null);
  return (
    <ChatPanel
      documentId="doc-1"
      conversation={conversation}
      defaultScope="course"
      reader={reader}
      questionFocusRequest={request}
      messageExtras={{ renderAction: () => null }}
    />
  );
}

const reader: ChatReader = { selections: [], currentPassage: null, page: 1, fileType: "pdf", onRemoveSelection: () => {} };

beforeEach(() => {
  server.use(
    http.get(`${API_URL}/conversations`, () =>
      HttpResponse.json([{ id: "conversation-1", title: "Cells", created_at: "2026-12-01T10:00:00Z", last_activity_at: "2026-12-01T10:00:00Z" }]),
    ),
    http.get(`${API_URL}/models`, () =>
      HttpResponse.json([{ id: "qwen3:4b", label: "Qwen", provider: "ollama", tier: "free", cost_level: "free", is_local: true }]),
    ),
    http.get(`${API_URL}/conversations/:conversationId/messages`, () => HttpResponse.json([])),
  );
});

function renderPanel(questionFocusRequest: number) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const panel = (request: number) => <Panel request={request} />;
  const result = render(panel(questionFocusRequest), { wrapper });
  return { rerenderWith: (request: number) => result.rerender(panel(request)) };
}

test("focuses the question box once for each request", async () => {
  const { rerenderWith } = renderPanel(0);
  const questionBox = await screen.findByLabelText("Question");
  expect(questionBox).not.toHaveFocus();

  rerenderWith(1);
  expect(questionBox).toHaveFocus();

  questionBox.blur();
  rerenderWith(1);
  expect(questionBox).not.toHaveFocus();

  rerenderWith(2);
  expect(questionBox).toHaveFocus();
});

test("focuses the question box for a request made before the panel opened", async () => {
  renderPanel(1);

  const questionBox = await screen.findByLabelText("Question");

  expect(questionBox).toHaveFocus();
});
