import type { ReactNode } from "react";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-[22rem] flex-col gap-6 pt-4 sm:pt-10">
      <h1 className="text-center text-2xl font-semibold tracking-[-0.02em]">{title}</h1>
      {children}
    </section>
  );
}
