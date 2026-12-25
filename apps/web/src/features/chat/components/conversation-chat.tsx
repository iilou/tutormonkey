"use client";

import { ArrowUp, Square } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import type { ChatModel, Message, ReaderPassage } from "@/types/api";

import { useMessages } from "../api/get-messages";
import { useChatStream } from "../hooks/use-chat-stream";
import type { ChatScope } from "../utils/chat-scope";
import { isQuizCommand, type QuizRequest } from "../utils/quiz-request";
import { contextLimitMessage } from "../utils/selected-passages";
import type { TranscriptCard } from "../utils/transcript";
import { ComposerMessages } from "./composer-messages";
import { ConversationMessages } from "./conversation-messages";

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
  cards?: TranscriptCard[];
  notice?: string;
  onStartQuiz?: (request: QuizRequest) => Promise<boolean>;
  customComposer?: ReactNode;
  renderMessageAction: (message: Message) => ReactNode;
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
  onReplyFinished = () => {},
  modelControl,
  focusQuestion = false,
  onQuestionFocused = () => {},
  cards,
  notice = "",
  onStartQuiz,
  customComposer,
  renderMessageAction,
}: ConversationChatProps) {
  const messagesQuery = useMessages({ conversationId });
  const questionBox = useRef<HTMLTextAreaElement>(null);
  const chat = useChatStream(conversationId, onReplyFinished);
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

  async function startQuiz(request: QuizRequest) {
    const hasStarted = await onStartQuiz?.(request);
    if (hasStarted) {
      setQuestion("");
    }
  }

  function send() {
    if (!canSend) {
      return;
    }
    if (onStartQuiz && isQuizCommand(question)) {
      void startQuiz({ prompt: question.trim(), model: model.id });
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
        cards={cards}
        liveReply={chat.liveReply}
        documentId={documentId}
        conversationId={conversationId}
        renderMessageAction={renderMessageAction}
      />
      <div className="shrink-0 space-y-2 px-4 py-4 sm:px-6">
        <ComposerMessages error={chat.error} contextError={contextError} notices={[chat.notice, notice]} />
        {customComposer}
        {!customComposer && (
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
        )}
      </div>
    </div>
  );
}
