"use client";

import { ArrowUp, Square } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import type { ChatModel, Message, ReaderPassage } from "@/types/api";

import { useMessages } from "../api/get-messages";
import { useChatStream } from "../hooks/use-chat-stream";
import type { SavedReply } from "../utils/chat-events";
import type { ChatScope } from "../utils/chat-scope";
import { contextLimitMessage } from "../utils/selected-passages";
import { ComposerMessages } from "./composer-messages";
import { ConversationMessages, type ReturnTarget } from "./conversation-messages";

const MAX_QUESTION_LENGTH = 2_000;

type ConversationChatProps = {
  conversationId: string;
  documentId: string;
  page: number;
  model: ChatModel | undefined;
  scope: ChatScope;
  context: ReaderPassage[];
  contextPreview: ReactNode;
  onSent: () => void;
  onReplyFinished?: () => void;
  modelControl: ReactNode;
  focusQuestion?: boolean;
  onQuestionFocused?: () => void;
  onReplySaved?: (reply: SavedReply, model: string) => void;
  returnTarget?: ReturnTarget | null;
  renderMessageAction: (message: Message) => ReactNode;
  renderMessageAddon?: (message: Message) => ReactNode;
};

export function ConversationChat({
  conversationId,
  documentId,
  page,
  model,
  scope,
  context,
  contextPreview,
  onSent,
  onReplyFinished,
  modelControl,
  focusQuestion = false,
  onQuestionFocused = () => {},
  onReplySaved,
  returnTarget = null,
  renderMessageAction,
  renderMessageAddon,
}: ConversationChatProps) {
  const messagesQuery = useMessages({ conversationId });
  const questionBox = useRef<HTMLTextAreaElement>(null);
  const chat = useChatStream(conversationId, { onReplySaved, onReplyFinished });
  const [question, setQuestion] = useState("");
  const hasQuestion = question.trim() !== "";
  const contextError = contextLimitMessage(context);
  const isContextValid = contextError === null;
  const canSend = model !== undefined && hasQuestion && isContextValid && !chat.isStreaming && messagesQuery.data !== undefined;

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
    void chat.send({
      question: question.trim(),
      model: model.id,
      document_id: documentId,
      page,
      context,
      ...scope,
    });
    setQuestion("");
    onSent();
  }

  function retry(question: Message) {
    if (!model) {
      return;
    }
    void chat.retry(question, { model: model.id, ...scope });
  }

  function sendWithKeyboard(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!event.ctrlKey || event.key !== "Enter" || event.repeat) {
      return;
    }
    event.preventDefault();
    send();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:min-h-72">
      <ConversationMessages
        messagesQuery={messagesQuery}
        liveReply={chat.liveReply}
        isSettling={chat.isSettling}
        onRetry={model && retry}
        returnTarget={returnTarget}
        documentId={documentId}
        conversationId={conversationId}
        renderMessageAction={renderMessageAction}
        renderMessageAddon={renderMessageAddon}
      />
      <div className="shrink-0 space-y-2 px-4 py-4 sm:px-6">
        <ComposerMessages contextError={contextError} notices={[chat.notice]} />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <Surface variant="floating" padding="sm" className="space-y-2">
            {contextPreview}
            {model && (
              <>
                <label htmlFor="chat-question" className="sr-only">
                  Question
                </label>
                <Textarea
                  variant="bare"
                  ref={questionBox}
                  id="chat-question"
                  rows={2}
                  maxLength={MAX_QUESTION_LENGTH}
                  value={question}
                  placeholder="Ask about this document…"
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={sendWithKeyboard}
                  disabled={chat.isStreaming}
                  className="max-h-32"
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
          </Surface>
        </form>
      </div>
    </div>
  );
}
