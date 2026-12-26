import { ChevronLeft, ChevronRight } from "lucide-react";

import { IconButton } from "@/components/ui/button";

type QuizPagerProps = {
  index: number;
  count: number;
  onChange: (index: number) => void;
};

export function QuizPager({ index, count, onChange }: QuizPagerProps) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton label="Previous question" size="sm" disabled={index === 0} onClick={() => onChange(index - 1)}>
        <ChevronLeft />
      </IconButton>
      <span className="text-xs text-fg-muted tabular-nums">
        <span className="sr-only">Question </span>
        {index + 1} of {count}
      </span>
      <IconButton label="Following question" size="sm" disabled={index === count - 1} onClick={() => onChange(index + 1)}>
        <ChevronRight />
      </IconButton>
    </div>
  );
}
