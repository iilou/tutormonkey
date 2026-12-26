import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Message } from "@/types/api";

import { MessageList } from "../components/message-list";
import type { LiveReply } from "../hooks/use-chat-stream";
import { makeQuestion, makeReply } from "./messages";

test("tags each reply with the scope it searched", () => {
  const messages = [
    makeReply("1", { scope: "global" }),
    makeReply("2", { scope: "document" }),
    makeReply("3", { scope: "course" }),
    makeReply("4", { scope: "none" }),
    makeReply("5"),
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
  const messages = [makeReply("1"), makeReply("2", { has_quiz: true })];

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

function renderTurns(messages: Message[], changes: { liveReply?: LiveReply; isSettling?: boolean } = {}) {
  const onRetry = vi.fn();
  render(
    <MessageList
      messages={messages}
      liveReply={null}
      onRetry={onRetry}
      documentId="doc-1"
      conversationId="conv-1"
      renderMessageAction={() => null}
      {...changes}
    />,
  );
  return onRetry;
}

test("a reply that failed with no text sits under its question, and only the newest can be tried again", async () => {
  const newest = makeQuestion("3");
  const onRetry = renderTurns([
    makeQuestion("1"),
    makeReply("2", { status: "failed", content: "" }),
    newest,
    makeReply("4", { status: "stopped", content: "" }),
  ]);

  const [first, second] = screen.getAllByRole("listitem");
  expect(first).toHaveTextContent("Question 1No reply.");
  expect(second).toHaveTextContent("Stopped.");
  expect(screen.queryByText(/gpt-6-luna/)).not.toBeInTheDocument();
  expect(within(first).queryByRole("button")).not.toBeInTheDocument();
  await userEvent.click(within(second).getByRole("button", { name: "Try again" }));
  expect(onRetry).toHaveBeenCalledExactlyOnceWith(newest);
});

test("a reply cut short keeps its text and can be tried again, but not copied", () => {
  renderTurns([makeQuestion("1"), makeReply("2", { status: "failed", content: "Half an answer" })]);

  expect(screen.getByText("Half an answer")).toBeInTheDocument();
  expect(screen.getByText("Failed")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Copy" })).not.toBeInTheDocument();
});

test("every finished reply can be copied, and only the newest tried again", () => {
  renderTurns([makeQuestion("1"), makeReply("2"), makeQuestion("3"), makeReply("4")]);

  const [first, second] = screen.getAllByRole("listitem");
  expect(within(first).getAllByRole("button").map((button) => button.title)).toEqual(["Copy"]);
  expect(within(second).getAllByRole("button").map((button) => button.title)).toEqual(["Copy", "Try again"]);
});

test("a reply with a quiz can't be tried again", () => {
  renderTurns([makeQuestion("1"), makeReply("2", { has_quiz: true })]);

  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
});

test("a retry streams in place of the old reply", () => {
  const liveReply = { question: "Question 1", content: "New answer", questionId: "1" };
  renderTurns([makeQuestion("1"), makeReply("2")], { liveReply });

  expect(screen.getAllByText("Question 1")).toHaveLength(1);
  expect(screen.getByText("New answer")).toBeInTheDocument();
  expect(screen.queryByText("Reply 2")).not.toBeInTheDocument();
});

test("a question isn't called unanswered while a stopped reply is still being saved", () => {
  renderTurns([makeQuestion("1")], { isSettling: true });

  expect(screen.queryByText("No reply.")).not.toBeInTheDocument();
});
