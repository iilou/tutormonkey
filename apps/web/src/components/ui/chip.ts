import { cn } from "@/utils/cn";

const tones = {
  context: "border-transparent bg-active text-fg-secondary hover:bg-raised hover:text-fg",
  source: "border-transparent bg-hover text-fg-secondary hover:bg-active hover:text-fg",
  dashed: "border-dashed border-line-strong bg-transparent text-fg-muted",
  label: "border-transparent bg-active font-mono text-fg-muted",
  danger: "border-transparent bg-danger-surface font-mono text-danger",
};

const sizes = {
  xs: "h-5 gap-1 px-2 text-2xs",
  sm: "h-6 gap-1",
  md: "min-h-7 gap-1.5 px-2",
};

type ChipStyleOptions = {
  tone: keyof typeof tones;
  size: keyof typeof sizes;
  className?: string;
};

export function chipStyles({ tone, size, className }: ChipStyleOptions) {
  return cn(
    "inline-flex max-w-full shrink-0 items-center rounded-full border text-left text-xs",
    "transition-colors duration-150 ease-out",
    "[&>svg]:size-3 [&>svg]:shrink-0 [&>svg]:text-fg-muted",
    tones[tone],
    sizes[size],
    className,
  );
}
