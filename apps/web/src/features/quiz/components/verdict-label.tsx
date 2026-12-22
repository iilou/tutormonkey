import { CircleCheck, CircleDashed, CircleDot, CircleX, type LucideIcon } from "lucide-react";

import type { KeyPointMark, QuizQuestion, QuizVerdict } from "@/types/api";

type Verdict = QuizVerdict | KeyPointMark | "skipped" | "open";

const verdicts: Record<Verdict, { label: string; icon: LucideIcon }> = {
  correct: { label: "Correct", icon: CircleCheck },
  full: { label: "Full", icon: CircleCheck },
  partial: { label: "Partial", icon: CircleDot },
  incorrect: { label: "Incorrect", icon: CircleX },
  missing: { label: "Missing", icon: CircleX },
  skipped: { label: "Skipped", icon: CircleDashed },
  open: { label: "Not answered", icon: CircleDashed },
};

export function VerdictLabel({ verdict }: { verdict: Verdict }) {
  const { label, icon: Icon } = verdicts[verdict];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-fg [&>svg]:size-4">
      <Icon aria-hidden="true" />
      {label}
    </span>
  );
}

export function verdictText(verdict: Verdict) {
  return verdicts[verdict].label;
}

export function questionVerdict({ status, verdict }: QuizQuestion): Verdict {
  if (verdict) {
    return verdict;
  }
  if (status === "skipped") {
    return "skipped";
  }
  return "open";
}
