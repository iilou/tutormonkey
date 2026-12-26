"use client";

import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import type { ChatModel, Quiz } from "@/types/api";
import { cn } from "@/utils/cn";

import { useCardFocus } from "../hooks/use-card-focus";
import { useQuizActions } from "../hooks/use-quiz-actions";
import { useSteadyTop } from "../hooks/use-steady-top";
import { scopeLabel } from "../utils/scope-label";
import { AnswerForm } from "./answer-form";
import { QuestionResult } from "./question-result";
import { QuizPager } from "./quiz-pager";
import { QuizScore } from "./quiz-score";
import { questionVerdict, VerdictLabel, verdictText } from "./verdict-label";

type QuizCardProps = {
  quiz: Quiz;
  model: ChatModel | undefined;
  currentDocumentId: string;
  onSpent: () => void;
};

export function QuizCard({ quiz, model, currentDocumentId, onSpent }: QuizCardProps) {
  const card = useRef<HTMLElement>(null);
  const questionTextId = useId();
  const [reviewedIndex, setReviewedIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState({ questionId: "", text: "" });
  const [hasActed, setHasActed] = useState(false);
  const { progress, isBusy, sendAnswer, askNext, skipQuestion } = useQuizActions(quiz, model, onSpent);
  const focusNextControl = useCardFocus(card, quiz, isBusy);

  const newestIndex = quiz.questions.length - 1;
  const index = reviewedIndex ?? newestIndex;
  const question = quiz.questions.at(index);
  useSteadyTop(card, `${question?.id} ${question?.status}`);
  const isDisabled = isBusy || model === undefined;
  const canAskNext = index === newestIndex && question?.status !== "open" && quiz.exhausted_at === null;

  let draftText = "";
  if (question && draft.questionId === question.id) {
    draftText = draft.text;
  }
  let announcement = progress;
  if (!progress && hasActed && question && question.status !== "open") {
    announcement = `Result: ${verdictText(questionVerdict(question))}`;
  }
  let heading = `Quiz: ${scopeLabel(quiz)}`;
  if (quiz.document_id !== currentDocumentId) {
    heading = `${heading} · ${quiz.document_name}`;
  }

  function act(action: () => void) {
    setHasActed(true);
    setReviewedIndex(null);
    focusNextControl();
    action();
  }

  return (
    <Surface
      ref={card}
      as="section"
      aria-label="Quiz"
      tabIndex={-1}
      padding="sm"
      className="flex scroll-mt-6 flex-col gap-3 outline-none"
    >
      <div className="flex min-h-7 items-center justify-between gap-2">
        <p className="min-w-0 truncate text-xs text-fg-muted" title={heading}>
          {heading}
        </p>
        {question && (
          <QuizPager
            index={index}
            count={quiz.questions.length}
            onChange={(next) => setReviewedIndex(next === newestIndex ? null : next)}
          />
        )}
      </div>
      {question && (
        <p id={questionTextId} className="text-sm wrap-anywhere whitespace-pre-wrap text-fg">
          {question.question}
        </p>
      )}
      {question?.status === "open" && (
        <AnswerForm
          key={question.id}
          question={question}
          questionTextId={questionTextId}
          answer={draftText}
          onChange={(text) => setDraft({ questionId: question.id, text })}
          isDisabled={isDisabled}
          onAnswer={(text) => act(() => sendAnswer(question.id, text))}
          onSkip={() => act(() => skipQuestion(question.id))}
        />
      )}
      {question && question.status !== "open" && (
        <>
          <VerdictLabel verdict={questionVerdict(question)} />
          <QuestionResult
            question={question}
            currentDocumentId={currentDocumentId}
            conversationId={quiz.conversation_id}
          />
        </>
      )}
      {canAskNext && (
        <div className="flex justify-end">
          <Button data-next variant="primary" size="sm" disabled={isDisabled} onClick={() => act(askNext)}>
            Next question
          </Button>
        </div>
      )}
      {quiz.notice && index === newestIndex && <p className="text-sm text-fg-secondary">{quiz.notice}</p>}
      <p role="status" className={cn("text-xs text-fg-muted", !progress && "sr-only")}>
        {announcement}
      </p>
      <QuizScore
        summary={quiz.summary}
        currentDocumentId={currentDocumentId}
        conversationId={quiz.conversation_id}
      />
    </Surface>
  );
}
