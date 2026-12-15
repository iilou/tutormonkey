import type { CostLevel } from "@/types/api";
import { cn } from "@/utils/cn";

const FILLED_BARS: Record<CostLevel, number> = {
  free: 0,
  cheap: 1,
  pricey: 3,
};

const LABELS: Record<CostLevel, string> = {
  free: "Free",
  cheap: "Low cost",
  pricey: "Higher cost",
};

const BARS = [
  { x: 2, height: 5 },
  { x: 6.5, height: 8.5 },
  { x: 11, height: 12 },
];

export function CostIcon({ level }: { level: CostLevel }) {
  const filledBars = FILLED_BARS[level];

  return (
    <svg role="img" aria-label={LABELS[level]} viewBox="0 0 16 16" className="size-4 shrink-0">
      {BARS.map((bar, index) => {
        const isFilled = index < filledBars;
        return (
          <rect
            key={bar.x}
            data-filled={isFilled}
            x={bar.x}
            y={14 - bar.height}
            width={3}
            height={bar.height}
            rx={0.75}
            className={cn(isFilled && "fill-current", !isFilled && "fill-fg-muted/30")}
          />
        );
      })}
    </svg>
  );
}
