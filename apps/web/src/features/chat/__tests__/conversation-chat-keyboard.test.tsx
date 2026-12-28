import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { ChatModel, Message } from "@/types/api";

import { ConversationChat } from "../components/conversation-chat";
import { makeReply } from "./messages";

const model: ChatModel = {
  id: "qwen3:4b",
  label: "Qwen",
  provider: "ollama",
  tier: "free",
  cost_level: "free",
  is_local: true,
};

async function openChat() {
  const sentQuestions: string[] = [];
  const sentPages: number[] = [];
  server.use(
    http.get(`${API_URL}/conversations/:conversationId/messages`, () => HttpResponse.json([])),
    http.post(`${API_URL}/conversations/:conversationId/messages/stream`, async ({ request }) => {
      const body = (await request.json()) as { question: string; page: number };
      sentQuestions.push(body.question);
      sentPages.push(body.page);
      return new HttpResponse("", { headers: { "Content-Type": "text/event-stream" } });
    }),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ConversationChat
        conversationId="conversation-1"
        documentId="doc-1"
        settings={{ model, scope: "global", page: 12, context: [], includePage: () => {} }}
        contextPreview={null}
        controls={null}
        focus={{ isRequested: false, onFocused: () => {} }}
        messageExtras={{ renderAction: () => null }}
      />
    </QueryClientProvider>,
  );
  const questionBox = await screen.findByLabelText("Question");
  fireEvent.change(questionBox, { target: { value: "What is a cell?" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  return { questionBox, sentQuestions, sentPages };
}

test("ctrl+enter sends the question and clears the box", async () => {
  const { questionBox, sentQuestions, sentPages } = await openChat();

  fireEvent.keyDown(questionBox, { key: "Enter", ctrlKey: true });

  expect(questionBox).toHaveValue("");
  await waitFor(() => expect(sentQuestions).toEqual(["What is a cell?"]));
  expect(sentPages).toEqual([12]);
});

test("enter alone keeps the question for a new line", async () => {
  const { questionBox, sentQuestions } = await openChat();

  const wasNotPrevented = fireEvent.keyDown(questionBox, { key: "Enter" });

  expect(wasNotPrevented).toBe(true);
  expect(questionBox).toHaveValue("What is a cell?");
  expect(sentQuestions).toEqual([]);
});

test("ctrl+enter does nothing when the question is blank", async () => {
  const { questionBox, sentQuestions } = await openChat();
  fireEvent.change(questionBox, { target: { value: "  " } });

  fireEvent.keyDown(questionBox, { key: "Enter", ctrlKey: true });

  expect(questionBox).toHaveValue("  ");
  expect(sentQuestions).toEqual([]);
});

test("typing a question doesn't re-render the replies", async () => {
  const reply = makeReply("reply-1");
  server.use(
    http.get(`${API_URL}/conversations/:conversationId/messages`, () => HttpResponse.json([reply])),
  );
  const renderMessageAction = vi.fn((message: Message) => <span>Action for {message.id}</span>);
  renderWithQueryClient(
    <ConversationChat
      conversationId="conversation-1"
      documentId="doc-1"
      settings={{ model, scope: "global", page: 12, context: [], includePage: () => {} }}
      contextPreview={null}
      controls={null}
      focus={{ isRequested: false, onFocused: () => {} }}
      messageExtras={{ renderAction: renderMessageAction }}
    />,
  );
  await screen.findByText("Action for reply-1");
  renderMessageAction.mockClear();

  fireEvent.change(screen.getByLabelText("Question"), { target: { value: "What is a cell?" } });

  expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  expect(renderMessageAction).not.toHaveBeenCalled();
});
