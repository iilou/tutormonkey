import type { Message } from "./types";
import { useChatQuery } from "./use-chat-query";

const statusLabel = {
  pending: "Pending",
  streaming: "In progress",
  failed: "Failed",
  cancelled: "Interrupted",
} as const;

export function ConversationHistory({ conversationId }: { conversationId: string }) {
  const { result, retry } = useChatQuery<Message[]>(`/api/conversations/${conversationId}/messages`);

  if (result.status === "loading") return <p role="status">Loading messages…</p>;
  if (result.status === "error") {
    return (
      <div role="alert">
        Couldn’t load messages.{" "}
        <button type="button" className="underline" onClick={retry}>Retry messages</button>
      </div>
    );
  }
  return result.data.length === 0 ? <p>No messages yet.</p> : (
    <ol aria-label="Conversation history" className="max-h-64 space-y-2 overflow-auto">
      {result.data.map((message) => (
        <li key={message.id} className="rounded-md border bg-background p-2">
          <p className="font-medium">
            {message.role === "user" ? "You" : "Assistant"}
            {message.status !== "completed" && ` · ${statusLabel[message.status]}`}
          </p>
          <p className="wrap-anywhere whitespace-pre-wrap">{message.content}</p>
        </li>
      ))}
    </ol>
  );
}
