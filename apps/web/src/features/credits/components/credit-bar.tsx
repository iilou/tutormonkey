import { cn } from "@/utils/cn";

import { type CreditLevel, creditLevel, formatCredit } from "../utils/credit-level";

const FILLS: Record<CreditLevel, string> = {
  good: "bg-success",
  low: "bg-warning",
  out: "bg-danger",
};

export function CreditBar({ label, balance, cap, className }: {
  label: string;
  balance: number;
  cap: number;
  className?: string;
}) {
  const level = creditLevel(balance);
  const shownBalance = Math.min(Math.max(balance, 0), cap);
  const filledPercent = (shownBalance / cap) * 100;

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={cap}
      aria-valuenow={shownBalance}
      aria-valuetext={`${formatCredit(balance)} of ${formatCredit(cap)}`}
      data-level={level}
      className={cn("h-1 overflow-hidden rounded-full bg-active", className)}
    >
      <div className={cn("h-full rounded-full", FILLS[level])} style={{ width: `${filledPercent}%` }} />
    </div>
  );
}
