import type { ReactNode } from "react";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6 rounded-tray bg-surface p-8 ring-1 ring-line-faint inset-shadow-lit">
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-[-0.04em]">{title}</h1>
      {children}
    </section>
  );
}
