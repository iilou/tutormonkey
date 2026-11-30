import type { ReactNode } from "react";

export function GallerySection({ number, title, children }: { number: string; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="flex gap-2 text-sm font-normal text-fg-muted">
        <span className="tabular-nums">{number}</span>
        <span>{title}</span>
      </h2>
      {children}
    </section>
  );
}
