"use client";

import { type ReactNode, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import type { ChatModel, Quiz } from "@/types/api";
import { cn } from "@/utils/cn";

import { useAnswerQuestion } from "../api/answer-question";
import { useEndQuiz } from "../api/end-quiz";
import { useNextQuestion } from "../api/next-question";
import { useSkipQuestion } from "../api/skip-question";
import { scopeLabel } from "../utils/scope-label";
import { AnswerForm } from "./answer-form";
import { QuestionResult } from "./question-result";
import { questionVerdict, VerdictLabel, verdictText } from "./verdict-label";

type QuizComposerProps = {
  quiz: Quiz;
  model: ChatModel | undefined;
  modelControl: ReactNode;
  currentDocumentId: string;
  onSpent: () => void;
  onNotice: (notice: string) => void;
};

export function QuizComposer({ quiz, model, modelControl, currentDocumentId, onSpent, onNotice }: QuizComposerProps) {
  const questionTextId = useId();
  const [hasActed, setHasActed] = useState(false);
  const answer = useAnswerQuestion();
  const skip = useSkipQuestion();
  const end = useEndQuiz();
  const next = useNextQuestion({
    mutationConfig: {
      onSuccess: ({ notice }) => {
        if (notice) {
          onNotice(notice);
        }
      },
    },
  });
  const question = quiz.questions.at(-1);
  const isBusy = answer.isPending || skip.isPending || next.isPending || end.isPending;
  const error = answer.error ?? skip.error ?? next.error ?? end.error;
  const isDisabled = isBusy || model === undefined;

  let progress = "";
  if (answer.isPending) {
    progress = "Checking your answer…";
  } else if (skip.isPending || next.isPending) {
    progress = "Writing a question…";
  }

  let announcement = progress;
  if (!progress && hasActed && question && question.status !== "open") {
    announcement = `Result: ${verdictText(questionVerdict(question))}`;
  }

  function forgetErrors() {
    setHasActed(true);
    for (const action of [answer, skip, next, end]) {
      action.reset();
    }
  }

  function sendAnswer(questionId: string, text: string | null) {
    if (model) {
      forgetErrors();
      answer.mutate({ quizId: quiz.id, questionId, data: { model: model.id, answer: text } }, { onSettled: onSpent });
    }
  }

  function askNext() {
    if (model) {
      forgetErrors();
      next.mutate({ quizId: quiz.id, model: model.id }, { onSettled: onSpent });
    }
  }

  function skipQuestion(questionId: string) {
    forgetErrors();
    skip.mutate({ quizId: quiz.id, questionId }, { onSuccess: askNext });
  }

  let heading = `Quizzing: ${scopeLabel(quiz)}`;
  if (quiz.document_id !== currentDocumentId) {
    heading = `${heading} · ${quiz.document_name}`;
  }

  return (
    <Surface as="section" aria-label="Quiz" variant="floating" padding="sm" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs text-fg-muted">{heading}</p>
        <Button
          variant="ghost"
          size="sm"
          disabled={isBusy}
          onClick={() => {
            forgetErrors();
            end.mutate({ quizId: quiz.id });
          }}
        >
          End quiz
        </Button>
      </div>
      {question && (
        <div className="max-h-[45dvh] space-y-3 overflow-auto">
          <div className="space-y-1">
            <p className="text-xs text-fg-muted">Question {question.position + 1}</p>
            <p id={questionTextId} className="text-sm wrap-anywhere whitespace-pre-wrap text-fg">
              {question.question}
            </p>
          </div>
          {question.status === "open" && (
            <AnswerForm
              key={question.id}
              question={question}
              questionTextId={questionTextId}
              isDisabled={isDisabled}
              autoFocus={hasActed}
              onAnswer={(text) => sendAnswer(question.id, text)}
              onSkip={() => skipQuestion(question.id)}
              modelControl={modelControl}
            />
          )}
          {question.status !== "open" && (
            <>
              <VerdictLabel verdict={questionVerdict(question)} />
              <QuestionResult
                question={question}
                currentDocumentId={currentDocumentId}
                conversationId={quiz.conversation_id}
              />
            </>
          )}
        </div>
      )}
      {question?.status !== "open" && (
        <div className="flex items-center justify-between gap-2">
          {modelControl}
          <Button variant="primary" size="sm" disabled={isDisabled} autoFocus={hasActed} onClick={askNext}>
            Next question
          </Button>
        </div>
      )}
      <p role="status" className={cn("text-xs text-fg-muted", !progress && "sr-only")}>
        {announcement}
      </p>
      {error && !isBusy && (
        <p role="alert" className="text-xs text-danger">
          {error.message}
        </p>
      )}
    </Surface>
  );
}
