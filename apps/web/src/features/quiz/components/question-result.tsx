import { CitationLink } from "@/components/ui/citation-link";
import type { Citation, QuizKeyPoint, QuizQuestion } from "@/types/api";

import { VerdictLabel } from "./verdict-label";

type QuestionResultProps = {
  question: QuizQuestion;
  currentDocumentId: string;
  conversationId: string;
};

export function QuestionResult({ question, currentDocumentId, conversationId }: QuestionResultProps) {
  const { result } = question;
  if (!result) {
    return null;
  }
  const link = (citation: Citation) => (
    <CitationLink
      sourceId={citation.source_id}
      citation={citation}
      currentDocumentId={currentDocumentId}
      conversationId={conversationId}
    />
  );

  return (
    <div className="space-y-3 text-sm text-fg-secondary">
      {question.kind === "multiple_choice" && (
        <OptionList question={question} correctOptionId={result.correct_option_id} />
      )}
      {result.explanation && result.citation && (
        <p className="wrap-anywhere">
          {result.explanation} {link(result.citation)}
        </p>
      )}
      {question.kind === "short_answer" && question.answer && (
        <p className="wrap-anywhere whitespace-pre-wrap">
          <span className="text-fg-muted">Your answer: </span>
          {question.answer}
        </p>
      )}
      {result.key_points.length > 0 && (
        <ul role="list" aria-label="Key points" className="space-y-2">
          {result.key_points.map((keyPoint) => (
            <KeyPoint key={keyPoint.id} keyPoint={keyPoint} link={link} />
          ))}
        </ul>
      )}
      {result.incorrect_claims.map((claim) => (
        <div key={claim.claim} className="space-y-0.5 wrap-anywhere">
          <p className="font-medium text-fg">Incorrect: “{claim.claim}”</p>
          <p>
            {claim.correction} {link(claim.citation)}
          </p>
        </div>
      ))}
    </div>
  );
}

function OptionList({ question, correctOptionId }: { question: QuizQuestion; correctOptionId: string | null }) {
  return (
    <ul role="list" className="space-y-1">
      {question.options.map((option) => {
        const isRight = option.id === correctOptionId;
        const isChosen = option.id === question.answer;
        return (
          <li key={option.id} className="flex items-start justify-between gap-3 px-3 py-1">
            <span className="min-w-0 wrap-anywhere">
              {option.id}. {option.text}
            </span>
            <span className="flex shrink-0 flex-col items-end font-medium text-fg">
              {isRight && <span>Right answer</span>}
              {isChosen && <span>Your answer</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function KeyPoint({ keyPoint, link }: { keyPoint: QuizKeyPoint; link: (citation: Citation) => React.ReactNode }) {
  return (
    <li className="space-y-0.5">
      {keyPoint.mark && <VerdictLabel verdict={keyPoint.mark} />}
      <p className="wrap-anywhere">
        {keyPoint.text} {link(keyPoint.citation)}
      </p>
      {keyPoint.answer_phrase && <p className="wrap-anywhere text-fg-muted">“{keyPoint.answer_phrase}”</p>}
      {keyPoint.note && <p className="wrap-anywhere text-fg-muted">{keyPoint.note}</p>}
    </li>
  );
}
