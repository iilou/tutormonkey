"use client";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
import type { QuizQuestion } from "@/types/api";

const MAX_ANSWER_LENGTH = 2_000;

type AnswerFormProps = {
  question: QuizQuestion;
  questionTextId: string;
  answer: string;
  onChange: (answer: string) => void;
  isDisabled: boolean;
  onAnswer: (answer: string | null) => void;
  onSkip: () => void;
};

export function AnswerForm({
  question,
  questionTextId,
  answer,
  onChange,
  isDisabled,
  onAnswer,
  onSkip,
}: AnswerFormProps) {
  const trimmedAnswer = answer.trim();
  const isMultipleChoice = question.kind === "multiple_choice";

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onAnswer(trimmedAnswer);
      }}
    >
      {isMultipleChoice && (
        <RadioGroup
          label={question.question}
          options={question.options.map((option) => ({ id: option.id, label: `${option.id}. ${option.text}` }))}
          value={answer}
          onChange={onChange}
          disabled={isDisabled}
        />
      )}
      {!isMultipleChoice && (
        <Textarea
          aria-label="Your answer"
          aria-describedby={questionTextId}
          placeholder="Type your answer…"
          rows={3}
          maxLength={MAX_ANSWER_LENGTH}
          value={answer}
          onChange={(event) => onChange(event.target.value)}
          disabled={isDisabled}
        />
      )}
      <div className="flex flex-wrap items-center justify-end gap-1">
        <Button variant="ghost" size="sm" disabled={isDisabled} onClick={() => onAnswer(null)}>
          I don’t know
        </Button>
        <Button variant="ghost" size="sm" disabled={isDisabled} onClick={onSkip}>
          Skip
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={isDisabled || trimmedAnswer === ""}>
          Submit
        </Button>
      </div>
    </form>
  );
}
