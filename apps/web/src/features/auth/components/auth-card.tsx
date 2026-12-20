import type { ReactNode } from "react";

import { Surface } from "@/components/ui/surface";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-[24rem] flex-col gap-6 pt-4 sm:pt-10">
      <h1 className="headline-fill text-center text-[2rem]">{title}</h1>
      <Surface variant="paper" padding="lg" className="flex flex-col gap-5">
        {children}
      </Surface>
    </section>
  );
}
