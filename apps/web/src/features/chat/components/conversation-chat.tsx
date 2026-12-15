"use client";

import { ArrowUp, Square } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { IconButton } from "@/components/ui/button";
import type { ChatModel, Message, ReaderPassage } from "@/types/api";

import { useMessages } from "../api/get-messages";
import { useChatStream } from "../hooks/use-chat-stream";
import { contextLimitMessage } from "../utils/selected-passages";
import { MessageList } from "./message-list";

const MAX_QUESTION_LENGTH = 2_000;

type ConversationChatProps = {
  conversationId: string;
  documentId: string;
  model: ChatModel | undefined;
  context: ReaderPassage[];
  contextPreview: ReactNode;
  onSent: () => void;
  modelControl: ReactNode;
  focusQuestion?: boolean;
  onQuestionFocused?: () => void;
  renderMessageAction: (message: Message) => ReactNode;
};

export function ConversationChat({
  conversationId,
  documentId,
  model,
  context,
  contextPreview,
  onSent,
  modelControl,
  focusQuestion = false,
  onQuestionFocused = () => {},
  renderMessageAction,
}: ConversationChatProps) {
  const messagesQuery = useMessages({ conversationId });
  const questionBox = useRef<HTMLTextAreaElement>(null);
  const chat = useChatStream(conversationId);
  const [question, setQuestion] = useState("");
  const hasQuestion = question.trim() !== "";
  const contextError = contextLimitMessage(context);
  const isContextValid = contextError === null;
  const canSend = model !== undefined && hasQuestion && isContextValid && !chat.isStreaming && messagesQuery.isSuccess;

  useEffect(() => {
    const textarea = questionBox.current;
    if (!focusQuestion || !textarea) {
      return;
    }
    textarea.focus();
    onQuestionFocused();
  }, [focusQuestion, model, onQuestionFocused]);

  function send() {
    if (!canSend) {
      return;
    }
    void chat.send({ question: question.trim(), model: model.id, document_id: documentId, context });
    setQuestion("");
    onSent();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:min-h-72">
      <div className="min-h-24 flex-1 overflow-auto mx-4 py-5 pr-3 [mask-image:linear-gradient(to_bottom,transparent,black_1.25rem)] sm:mx-6">
        {messagesQuery.isPending && (
          <p role="status" className="text-fg-muted">
            Loading messages…
          </p>
        )}
        {messagesQuery.isError && (
          <p role="alert" className="text-danger">
            Couldn’t load messages.{" "}
            <button type="button" className="underline underline-offset-2" onClick={() => messagesQuery.refetch()}>
              Retry messages
            </button>
          </p>
        )}
        {messagesQuery.isSuccess && (
          <MessageList
            messages={messagesQuery.data}
            liveReply={chat.liveReply}
            documentId={documentId}
            conversationId={conversationId}
            renderMessageAction={renderMessageAction}
          />
        )}
      </div>
      <div className="shrink-0 space-y-2 px-4 py-4 sm:px-6">
        {chat.error && (
          <p role="alert" className="text-danger">
            {chat.error}
          </p>
        )}
        {contextError && (
          <p role="alert" className="text-xs text-danger">
            {contextError}
          </p>
        )}
        {chat.notice && (
          <p role="status" className="text-xs text-fg-muted">
            {chat.notice}
          </p>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <div className="space-y-2 rounded-floating border border-line-strong bg-surface-elevated p-3 shadow-floating">
            {contextPreview}
            {model && (
              <>
                <label htmlFor="chat-question" className="sr-only">
                  Question
                </label>
                <textarea
                  ref={questionBox}
                  id="chat-question"
                  rows={2}
                  maxLength={MAX_QUESTION_LENGTH}
                  value={question}
                  placeholder="Ask about this document…"
                  onChange={(event) => setQuestion(event.target.value)}
                  disabled={chat.isStreaming}
                  className="block max-h-32 min-h-12 w-full resize-none bg-transparent text-sm text-fg placeholder:text-fg-muted focus-visible:outline-none disabled:text-fg-disabled"
                />
              </>
            )}
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{modelControl}</div>
              {chat.isStreaming && (
                <IconButton label="Stop" variant="secondary" size="sm" onClick={chat.stop}>
                  <Square />
                </IconButton>
              )}
              {model && !chat.isStreaming && (
                <IconButton type="submit" label="Send" variant="primary" size="sm" disabled={!canSend}>
                  <ArrowUp />
                </IconButton>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
