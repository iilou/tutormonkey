"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CitationLink } from "@/components/ui/citation-link";
import { Surface } from "@/components/ui/surface";
import type { Quiz, QuizSummary } from "@/types/api";

import { scopeLabel } from "../utils/scope-label";
import { QuestionResult } from "./question-result";
import { questionVerdict, VerdictLabel } from "./verdict-label";

type QuizSummaryCardProps = {
  quiz: Quiz;
  currentDocumentId: string;
};

export function QuizSummaryCard({ quiz, currentDocumentId }: QuizSummaryCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const missed = quiz.summary?.missed ?? [];
  let toggleLabel = "Show questions";
  if (isOpen) {
    toggleLabel = "Hide questions";
  }

  return (
    <Surface as="section" aria-label="Finished quiz" padding="sm" className="space-y-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs text-fg-muted">
            Quiz: {scopeLabel(quiz)} · {quiz.document_name}
          </p>
          <p className="font-medium text-fg">{describeCounts(quiz.summary)}</p>
        </div>
        <Button variant="ghost" size="sm" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          {toggleLabel}
        </Button>
      </div>
      {missed.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-fg-muted">What you missed</p>
          <ul role="list" className="space-y-1 text-fg-secondary">
            {missed.map(({ text, citation }, index) => (
              <li key={index} className="wrap-anywhere">
                {text}{" "}
                <CitationLink
                  sourceId={citation.source_id}
                  citation={citation}
                  currentDocumentId={currentDocumentId}
                  conversationId={quiz.conversation_id}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {isOpen && (
        <ol role="list" className="space-y-4">
          {quiz.questions.map((question) => (
            <li key={question.id} className="space-y-2 border-t border-line pt-3">
              <p className="wrap-anywhere whitespace-pre-wrap text-fg">{question.question}</p>
              <VerdictLabel verdict={questionVerdict(question)} />
              <QuestionResult
                question={question}
                currentDocumentId={currentDocumentId}
                conversationId={quiz.conversation_id}
              />
            </li>
          ))}
        </ol>
      )}
    </Surface>
  );
}

function describeCounts(summary: QuizSummary | null) {
  if (!summary || summary.correct + summary.partial + summary.incorrect === 0) {
    return "No questions answered";
  }
  return `${summary.correct} correct · ${summary.partial} partial · ${summary.incorrect} incorrect`;
}
