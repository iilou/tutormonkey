import type { ReactNode } from "react";

import { Surface } from "@/components/ui/surface";
import { cn } from "@/utils/cn";

const sizes = {
  page: { padding: "xl", title: "font-display text-xl font-light tracking-[-0.02em]" },
  panel: { padding: "md", title: "text-sm font-medium" },
} as const;

type EmptyStateProps = {
  title: string;
  message?: string;
  size?: keyof typeof sizes;
  headingLevel?: "h1" | "h2" | "h3";
  children?: ReactNode;
};

export function EmptyState({ title, message, size = "page", headingLevel: Heading = "h2", children }: EmptyStateProps) {
  return (
    <Surface variant="paper" padding={sizes[size].padding} className="flex flex-col items-start gap-2 text-sm">
      <Heading className={cn("text-fg", sizes[size].title)}>{title}</Heading>
      {message && <p className="text-fg-muted">{message}</p>}
      {children && <div className="mt-2">{children}</div>}
    </Surface>
  );
}
