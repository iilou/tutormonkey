"use client";

import { useEffect, useState, type ReactNode } from "react";

import { ConversationHistory } from "./conversation-history";
import type { ChatModel, Message } from "./types";
import { useChatStream } from "./use-chat-stream";
import type { ReaderPassage } from "@/features/reader/reader-context";
import { ReaderIcon } from "@/features/reader/reader-icon";
import { useApiQuery } from "@/lib/api/use-api-query";

function responding(message: Message) {
  return message.status === "pending" || message.status === "streaming";
}

export function ConversationChat({
  conversationId, model, selections, current, renderMessageAction, contextPreview, modelControl,
}: {
  conversationId: string;
  model: ChatModel | undefined;
  selections: ReaderPassage[];
  current: ReaderPassage | null;
  renderMessageAction: (message: Message) => ReactNode;
  contextPreview: ReactNode;
  modelControl: ReactNode;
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
    <div className="flex min-h-0 flex-1 flex-col lg:min-h-72">
      <div className="min-h-24 max-h-[50dvh] flex-1 space-y-3 overflow-auto px-4 py-4 sm:px-5 lg:max-h-none">
        {result.status === "loading" && <p role="status" className="text-muted-foreground">Loading messages…</p>}
        {result.status === "error" && (
          <div role="alert" className="rounded-lg border bg-destructive-surface p-3 text-destructive">
            Couldn’t load messages.{" "}
            <button type="button" className="underline" onClick={retry}>Retry messages</button>
          </div>
        )}
        {(result.status === "ready" || messages.length > 0) && (
          <ConversationHistory messages={messages} renderMessageAction={renderMessageAction} />
        )}
      </div>
      <div className="shrink-0 space-y-2 px-3 pt-2 pb-3 sm:px-4">
        {waiting && !busy && <p role="status" className="text-xs text-muted-foreground">Checking for the saved reply…</p>}
        {error && <p role="alert" className="rounded-lg border bg-destructive-surface p-2 text-sm text-destructive">{error}</p>}
        <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          if (canSend && model) void send(question.trim(), model.id, selections, current, () => setQuestion(""));
        }}>
          <div className="space-y-2 rounded-xl border bg-card p-3">
            {contextPreview}
            {model && (
              <>
                <label htmlFor="chat-question" className="sr-only">Question</label>
                <textarea
                  id="chat-question" rows={2} maxLength={2_000} value={question}
                  placeholder="Ask about this document…"
                  onChange={(event) => setQuestion(event.target.value)}
                  disabled={busy} aria-describedby="chat-provider-disclosure"
                  className="block min-h-14 max-h-32 w-full resize-y rounded-sm bg-transparent py-1 font-serif text-base placeholder:text-muted-foreground disabled:opacity-60"
                />
              </>
            )}
            <div className="flex flex-wrap items-end gap-2 border-t pt-2">
              <div className="min-w-0 flex-1">{modelControl}</div>
              {model && (
                <button type="submit" disabled={!canSend} aria-label="Send" title="Send" className="button button-primary size-9 shrink-0 px-0">
                  <ReaderIcon name="send" />
                </button>
              )}
              {busy && <button type="button" onClick={stop} className="button button-secondary px-2">Stop</button>}
            </div>
          </div>
          {model && (
            <p id="chat-provider-disclosure" className="px-1 text-xs leading-relaxed text-muted-foreground">
              {model.local
                ? "Ollama processes your question, the previewed document context, and relevant conversation history on the API server."
                : `Sending shares your question, the previewed document context, and relevant conversation history with ${model.provider ?? "the selected provider"}.`}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
