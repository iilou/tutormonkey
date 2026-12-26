import { type ReactNode, useId } from "react";

import { Surface } from "@/components/ui/surface";

export function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <Surface as="section" variant="paper" padding="lg" aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4">
      <h2 id={titleId} className="text-base font-medium tracking-[-0.01em] text-fg">
        {title}
      </h2>
      {children}
    </Surface>
  );
}
