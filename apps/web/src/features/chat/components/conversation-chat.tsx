"use client";

import { type ReactNode, useState } from "react";

import { Icon } from "@/components/ui/icon";
import type { ChatModel, DocumentLocation, Message, ReaderPassage } from "@/types/api";

import { useMessages } from "../api/get-messages";
import { useChatStream } from "../hooks/use-chat-stream";
import { MessageList } from "./message-list";

const MAX_QUESTION_LENGTH = 2_000;

type ConversationChatProps = {
  conversationId: string;
  documentId: string;
  model: ChatModel | undefined;
  context: ReaderPassage[];
  contextPreview: ReactNode;
  modelControl: ReactNode;
  onGoToLocation: (location: DocumentLocation) => void;
  renderMessageAction: (message: Message) => ReactNode;
};

export function ConversationChat({
  conversationId,
  documentId,
  model,
  context,
  contextPreview,
  modelControl,
  onGoToLocation,
  renderMessageAction,
}: ConversationChatProps) {
  const messagesQuery = useMessages({ conversationId });
  const chat = useChatStream(conversationId);
  const [question, setQuestion] = useState("");
  const canSend = model !== undefined && question.trim() !== "" && !chat.isStreaming && messagesQuery.isSuccess;

  function send() {
    if (!canSend) {
      return;
    }
    void chat.send({ question: question.trim(), model: model.id, context });
    setQuestion("");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:min-h-72">
      <div className="min-h-24 max-h-[50dvh] flex-1 space-y-3 overflow-auto px-4 py-4 sm:px-5 lg:max-h-none">
        {messagesQuery.isPending && (
          <p role="status" className="text-muted-foreground">
            Loading messages…
          </p>
        )}
        {messagesQuery.isError && (
          <div role="alert" className="rounded-lg border bg-destructive-surface p-3 text-destructive">
            Couldn’t load messages.{" "}
            <button type="button" className="underline" onClick={() => messagesQuery.refetch()}>
              Retry messages
            </button>
          </div>
        )}
        {messagesQuery.isSuccess && (
          <MessageList
            messages={messagesQuery.data}
            liveReply={chat.liveReply}
            documentId={documentId}
            onGoToLocation={onGoToLocation}
            renderMessageAction={renderMessageAction}
          />
        )}
      </div>
      <div className="shrink-0 space-y-2 px-3 pt-2 pb-3 sm:px-4">
        {chat.error && (
          <p role="alert" className="rounded-lg border bg-destructive-surface p-2 text-sm text-destructive">
            {chat.error}
          </p>
        )}
        {chat.notice && (
          <p role="status" className="text-xs text-muted-foreground">
            {chat.notice}
          </p>
        )}
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <div className="space-y-2 rounded-xl border bg-card p-3">
            {contextPreview}
            {model && (
              <>
                <label htmlFor="chat-question" className="sr-only">
                  Question
                </label>
                <textarea
                  id="chat-question"
                  rows={2}
                  maxLength={MAX_QUESTION_LENGTH}
                  value={question}
                  placeholder="Ask about this document…"
                  onChange={(event) => setQuestion(event.target.value)}
                  disabled={chat.isStreaming}
                  aria-describedby="chat-provider-disclosure"
                  className="block min-h-14 max-h-32 w-full resize-y rounded-sm bg-transparent py-1 font-serif text-sm placeholder:text-muted-foreground disabled:opacity-60"
                />
              </>
            )}
            <div className="flex flex-wrap items-end gap-2 border-t pt-2">
              <div className="min-w-0 flex-1">{modelControl}</div>
              {model && (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send"
                  title="Send"
                  className="button button-primary size-9 shrink-0 px-0"
                >
                  <Icon name="send" />
                </button>
              )}
              {chat.isStreaming && (
                <button type="button" onClick={chat.stop} className="button button-secondary px-2">
                  Stop
                </button>
              )}
            </div>
          </div>
          {model && (
            <p id="chat-provider-disclosure" className="px-1 text-xs leading-relaxed text-muted-foreground">
              {providerDisclosure(model)}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

function providerDisclosure(model: ChatModel) {
  if (model.is_local) {
    return "Ollama answers on the API server using your question, the reader context, recent history, and matching library passages.";
  }
  return `${model.provider} receives your question, the reader context, recent history, and matching library passages.`;
}
