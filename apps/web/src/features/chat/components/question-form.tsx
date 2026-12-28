"use client";

import { ArrowUp, Square } from "lucide-react";
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";

const MAX_QUESTION_LENGTH = 2_000;

type QuestionFormProps = {
  hasModel: boolean;
  canAsk: boolean;
  isStreaming: boolean;
  contextPreview: ReactNode;
  modelControl: ReactNode;
  isFocusRequested: boolean;
  onFocused: () => void;
  onAsk: (question: string) => void;
  onStop: () => void;
};

export function QuestionForm({
  hasModel,
  canAsk,
  isStreaming,
  contextPreview,
  modelControl,
  isFocusRequested,
  onFocused,
  onAsk,
  onStop,
}: QuestionFormProps) {
  const questionBox = useRef<HTMLTextAreaElement>(null);
  const [question, setQuestion] = useState("");
  const canSend = canAsk && !isStreaming && question.trim() !== "";

  useEffect(() => {
    const textarea = questionBox.current;
    if (!isFocusRequested || !textarea) {
      return;
    }
    textarea.focus();
    onFocused();
  }, [isFocusRequested, hasModel, onFocused]);

  function send() {
    if (!canSend) {
      return;
    }
    onAsk(question.trim());
    setQuestion("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send();
  }

  function sendWithKeyboard(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!event.ctrlKey || event.key !== "Enter" || event.repeat) {
      return;
    }
    event.preventDefault();
    send();
  }

  return (
    <form onSubmit={submit}>
      <Surface variant="floating" padding="sm" className="space-y-2">
        {contextPreview}
        {hasModel && (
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
              disabled={isStreaming}
              className="max-h-32"
            />
          </>
        )}
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{modelControl}</div>
          {isStreaming && (
            <IconButton label="Stop" variant="secondary" size="sm" onClick={onStop}>
              <Square />
            </IconButton>
          )}
          {hasModel && !isStreaming && (
            <IconButton type="submit" label="Send" variant="primary" size="sm" disabled={!canSend}>
              <ArrowUp />
            </IconButton>
          )}
        </div>
      </Surface>
    </form>
  );
}
