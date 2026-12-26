"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CitationLink } from "@/components/ui/citation-link";
import type { QuizSummary } from "@/types/api";

type QuizScoreProps = {
  summary: QuizSummary;
  currentDocumentId: string;
  conversationId: string;
};

export function QuizScore({ summary, currentDocumentId, conversationId }: QuizScoreProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { correct, partial, incorrect, missed } = summary;
  if (correct + partial + incorrect === 0) {
    return null;
  }

  return (
    <div className="space-y-2 border-t border-line pt-2">
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-fg-muted">
          {correct} correct · {partial} partial · {incorrect} incorrect
        </p>
        {missed.length > 0 && (
          <Button variant="ghost" size="sm" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
            What you missed
          </Button>
        )}
      </div>
      {isOpen && (
        <ul role="list" aria-label="What you missed" className="space-y-1 text-sm text-fg-secondary">
          {missed.map(({ text, citation }, index) => (
            <li key={index} className="wrap-anywhere">
              {text}{" "}
              <CitationLink
                sourceId={citation.source_id}
                citation={citation}
                currentDocumentId={currentDocumentId}
                conversationId={conversationId}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
