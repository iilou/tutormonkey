"use client";

import { useEffect, useState, type ReactNode } from "react";

import { ConversationHistory } from "./conversation-history";
import type { ChatModel, Message } from "./types";
import { useChatStream } from "./use-chat-stream";
import type { ReaderPassage } from "@/features/reader/reader-context";
import { useApiQuery } from "@/lib/api/use-api-query";

function responding(message: Message) {
  return message.status === "pending" || message.status === "streaming";
}

export function ConversationChat({ conversationId, model, selections, current, renderMessageAction }: {
  conversationId: string;
  model: ChatModel | undefined;
  selections: ReaderPassage[];
  current: ReaderPassage | null;
  renderMessageAction: (message: Message) => ReactNode;
}) {
  const { result, refresh, retry } = useApiQuery<Message[]>(`/api/conversations/${conversationId}/messages`);
  const { busy, reply, error, send, stop } = useChatStream(conversationId, refresh);
  const [question, setQuestion] = useState("");
  const persisted = result.status === "ready" ? result.data : [];
  const waiting = persisted.some(responding);

  useEffect(() => {
    if (busy || !waiting) return;
    const timer = window.setTimeout(refresh, 1_500);
    return () => window.clearTimeout(timer);
  }, [busy, waiting, result, refresh]);

  const live = reply && !persisted.some((message) => message.id === reply.messageId) ? reply : null;
  const messages: Message[] = live ? [
    ...persisted,
    { id: "live-question", role: "user", content: live.question, status: "completed", created_at: "" },
    { id: "live-reply", role: "assistant", content: live.content, status: live.status, model: live.model, created_at: "" },
  ] : persisted;
  const canSend = !!model && !!question.trim() && !busy && !waiting && result.status === "ready";

  return (
    <div className="space-y-3">
      {result.status === "loading" && <p role="status">Loading messages…</p>}
      {result.status === "error" && (
        <div role="alert">
          Couldn’t load messages.{" "}
          <button type="button" className="underline" onClick={retry}>Retry messages</button>
        </div>
      )}
      {(result.status === "ready" || messages.length > 0) && (
        <ConversationHistory messages={messages} renderMessageAction={renderMessageAction} />
      )}
      {model && (
        <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          if (canSend) void send(question.trim(), model.id, selections, current, () => setQuestion(""));
        }}>
          <label htmlFor="chat-question" className="block font-medium">Question</label>
          <textarea
            id="chat-question" rows={3} maxLength={2_000} value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={busy} aria-describedby="chat-provider-disclosure"
            className="w-full rounded-md border border-input bg-background p-2"
          />
          <p id="chat-provider-disclosure" className="text-xs text-muted-foreground">
            {model.local
              ? "Ollama processes your question, the previewed document context, and relevant conversation history on the API server."
              : `Sending shares your question, the previewed document context, and relevant conversation history with ${model.provider ?? "the selected provider"}.`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={!canSend} className="rounded-md border bg-primary px-3 py-1 text-primary-foreground disabled:opacity-60">
              Send
            </button>
            {busy && <button type="button" onClick={stop} className="rounded-md border bg-background px-3 py-1">Stop</button>}
          </div>
        </form>
      )}
      {waiting && !busy && <p role="status">Checking for the saved reply…</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}
