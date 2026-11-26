"use client";

import { useState, type ReactNode } from "react";

import { Icon } from "@/components/ui/icon";
import type { DocumentPassage, NavigateToSource } from "@/lib/document-location";

import { ConversationHistory } from "./conversation-history";
import type { ChatModel, Message } from "./types";
import { useConversationChat } from "./use-conversation-chat";

export function ConversationChat({
  conversationId, documentId, model, selections, current, onNavigate, renderMessageAction, contextPreview, modelControl,
}: {
  conversationId: string;
  documentId: string;
  onNavigate: NavigateToSource;
  model: ChatModel | undefined;
  selections: DocumentPassage[];
  current: DocumentPassage | null;
  renderMessageAction: (message: Message) => ReactNode;
  contextPreview: ReactNode;
  modelControl: ReactNode;
}) {
  const { status, hasHistory, messages, busy, waiting, canSubmit, error, notice, send, retry, stop } =
    useConversationChat(conversationId);
  const [question, setQuestion] = useState("");
  const canSend = !!model && !!question.trim() && canSubmit;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:min-h-72">
      <div className="min-h-24 max-h-[50dvh] flex-1 space-y-3 overflow-auto px-4 py-4 sm:px-5 lg:max-h-none">
        {status === "loading" && !hasHistory && <p role="status" className="text-muted-foreground">Loading messages…</p>}
        {status === "error" && (
          <div role="alert" className="rounded-lg border bg-destructive-surface p-3 text-destructive">
            Couldn’t load messages.{" "}
            <button type="button" className="underline" onClick={retry}>Retry messages</button>
          </div>
        )}
        {(hasHistory || messages.length > 0) && (
          <ConversationHistory
            messages={messages} renderMessageAction={renderMessageAction} documentId={documentId} onNavigate={onNavigate}
          />
        )}
      </div>
      <div className="shrink-0 space-y-2 px-3 pt-2 pb-3 sm:px-4">
        {waiting && !busy && status !== "error" && (
          <p role="status" className="text-xs text-muted-foreground">Checking for the saved reply…</p>
        )}
        {error && <p role="alert" className="rounded-lg border bg-destructive-surface p-2 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-xs text-muted-foreground">{notice}</p>}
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
                  className="block min-h-14 max-h-32 w-full resize-y rounded-sm bg-transparent py-1 font-serif text-sm placeholder:text-muted-foreground disabled:opacity-60"
                />
              </>
            )}
            <div className="flex flex-wrap items-end gap-2 border-t pt-2">
              <div className="min-w-0 flex-1">{modelControl}</div>
              {model && (
                <button type="submit" disabled={!canSend} aria-label="Send" title="Send" className="button button-primary size-9 shrink-0 px-0">
                  <Icon name="send" />
                </button>
              )}
              {busy && <button type="button" onClick={stop} className="button button-secondary px-2">Stop</button>}
            </div>
          </div>
          {model && (
            <p id="chat-provider-disclosure" className="px-1 text-xs leading-relaxed text-muted-foreground">
              {model.local
                ? "Ollama uses your question, reader context, relevant history, and matching library passages on the API server."
                : model.library_evidence
                  ? `Voyage processes your question and matching passages for search. ${model.provider ?? "The selected model provider"} receives your question, reader context, relevant history, and selected library passages to answer.`
                  : `Sending shares your question, previewed context, and relevant history with ${model.provider ?? "the selected provider"}. Library search is off for this model.`}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
