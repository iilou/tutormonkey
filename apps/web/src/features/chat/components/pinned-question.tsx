import { cn } from "@/utils/cn";

import { questionBubble } from "./question-bubble";

type PinnedQuestionProps = {
  question: string;
  onShow: () => void;
};

export function PinnedQuestion({ question, onShow }: PinnedQuestionProps) {
  return (
    <div className="mx-4 flex shrink-0 justify-end overflow-hidden pr-3 pb-1 [scrollbar-gutter:stable] sm:mx-6">
      <button
        type="button"
        title="Back to this question"
        onClick={onShow}
        className={cn(
          questionBubble,
          "cursor-pointer truncate text-left text-sm leading-relaxed text-fg-secondary",
          "transition-colors duration-150 ease-out hover:bg-hover hover:text-fg focus-visible:-outline-offset-2",
        )}
      >
        <span className="sr-only">Back to question: </span>
        {question}
      </button>
    </div>
  );
}
