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

function messageAt(id: string, time: string): Message {
  return { ...makeReply(id, null), created_at: time };
}

const cards = [
  { id: "card-old", createdAt: "2026-12-01T09:00:00Z", node: "Old quiz" },
  { id: "card-middle", createdAt: "2026-12-01T10:05:00.123456Z", node: "Middle quiz" },
  { id: "card-new", createdAt: "2026-12-01T10:20:00Z", node: "New quiz" },
];
const timedMessages = [messageAt("1", "2026-12-01T10:00:00Z"), messageAt("2", "2026-12-01T10:10:00Z")];

function renderCards(messages: Message[], hasOlderMessages: boolean) {
  render(
    <MessageList
      messages={messages}
      cards={cards}
      hasOlderMessages={hasOlderMessages}
      liveReply={null}
      documentId="doc-1"
      conversationId="conv-1"
      renderMessageAction={() => null}
    />,
  );
  return screen.getAllByRole("listitem").map((item) => item.textContent?.match(/Old quiz|Middle quiz|New quiz|Reply \d/)?.[0]);
}

test("places cards among messages by time", () => {
  expect(renderCards(timedMessages, false)).toEqual(["Old quiz", "Reply 1", "Middle quiz", "Reply 2", "New quiz"]);
});

test("holds back cards older than the loaded messages", () => {
  expect(renderCards(timedMessages, true)).toEqual(["Reply 1", "Middle quiz", "Reply 2", "New quiz"]);
});

test("shows cards when there are no messages", () => {
  expect(renderCards([], false)).toEqual(["Old quiz", "Middle quiz", "New quiz"]);
});
