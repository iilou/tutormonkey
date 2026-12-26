import { render, screen } from "@testing-library/react";

import type { Message, MessageScope } from "@/types/api";

import { MessageList } from "../components/message-list";

function makeReply(id: string, scope: MessageScope | null): Message {
  return {
    id,
    role: "assistant",
    content: `Reply ${id}`,
    status: "completed",
    model: "gpt-6-luna",
    scope,
    citations: [],
    annotation: null,
    has_quiz: false,
    is_quiz_intro: false,
    created_at: "2026-12-01T10:00:00Z",
  };
}

test("tags each reply with the scope it searched", () => {
  const messages = [
    makeReply("1", "global"),
    makeReply("2", "document"),
    makeReply("3", "course"),
    makeReply("4", "none"),
    makeReply("5", null),
  ];

  render(
    <MessageList
      messages={messages}
      liveReply={null}
      documentId="doc-1"
      conversationId="conv-1"
      renderMessageAction={() => null}
    />,
  );

  const labels = screen.getAllByText(/^gpt-6-luna/).map((label) => label.textContent);
  expect(labels).toEqual([
    "Assistant gpt-6-luna (global)",
    "Assistant gpt-6-luna",
    "Assistant gpt-6-luna (course)",
    "Assistant gpt-6-luna (blind)",
    "Assistant gpt-6-luna",
  ]);
});

test("puts an add-on only on replies that carry a quiz, with the reply's own action beside it", () => {
  const messages = [makeReply("1", null), { ...makeReply("2", null), has_quiz: true }];

  render(
    <MessageList
      messages={messages}
      liveReply={null}
      documentId="doc-1"
      conversationId="conv-1"
      renderMessageAction={(message) => <p>Action {message.id}</p>}
      renderMessageAddon={(message) => <p>Add-on {message.id}</p>}
    />,
  );

  expect(screen.queryByText("Add-on 1")).not.toBeInTheDocument();
  expect(screen.getByText("Add-on 2")).toBeInTheDocument();
  expect(screen.getByText("Action 2")).toBeInTheDocument();
});
