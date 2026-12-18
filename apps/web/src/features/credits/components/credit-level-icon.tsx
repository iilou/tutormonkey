import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";

import { cn } from "@/utils/cn";

import { type CreditLevel, creditLevel, formatCredit } from "../utils/credit-level";

const ICONS = {
  good: CircleCheck,
  low: TriangleAlert,
  out: CircleX,
};

const COLORS: Record<CreditLevel, string> = {
  good: "text-success",
  low: "text-warning",
  out: "text-danger",
};

export function CreditLevelIcon({ balance, label }: { balance: number; label?: string }) {
  const level = creditLevel(balance);
  const Icon = ICONS[level];

  if (!label) {
    return <Icon aria-hidden="true" data-level={level} className={cn("size-4 shrink-0", COLORS[level])} />;
  }

  const description = `${label}: ${formatCredit(balance)} left`;

  return (
    <Icon
      role="img"
      aria-label={description}
      aria-hidden={false}
      data-level={level}
      className={cn("size-4 shrink-0", COLORS[level])}
    >
      <title>{description}</title>
    </Icon>
  );
}
