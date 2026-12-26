"use client";

import { ArrowRight } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "@/utils/cn";

import { DemoQuiz } from "./demo-quiz";
import { DemoAnswer, DemoQuestion } from "./demo-reply";
import { RefractoryPage, ThresholdPage } from "./sample-pages";

const demos = [
  {
    question: "Why can’t it fire again right away?",
    page: <RefractoryPage isHighlighted />,
    reply: (
      <DemoAnswer page={12}>
        Because the sodium channels are inactivated. They can’t reopen until the membrane has repolarised, so a
        stronger stimulus makes no difference.
      </DemoAnswer>
    ),
  },
  {
    question: "What does all-or-nothing mean?",
    page: <ThresholdPage />,
    reply: (
      <DemoAnswer page={9}>
        An action potential is either full size or absent. It fires when the membrane reaches about −55 mV. Below that,
        the change fades.
      </DemoAnswer>
    ),
  },
  {
    question: "Quiz me on this page",
    page: <RefractoryPage />,
    reply: <DemoQuiz />,
  },
];

export function LectureDemo({ children }: { children: ReactNode }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const active = demos[activeIndex];

  return (
    <section className="grid items-start gap-8 lg:grid-cols-[5fr_7fr] lg:gap-14">
      <div className="min-w-0">
        {children}
        <div role="group" aria-label="Try it" className="mt-11 border-t border-line">
          <p aria-hidden="true" className="pt-4 pb-2 text-fg-muted">
            Try it
          </p>
          {demos.map((demo, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={demo.question}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveIndex(index)}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between gap-3 border-b border-line py-3.5 text-left text-base",
                  "transition-colors duration-150 ease-out hover:text-fg",
                  isActive && "text-fg",
                )}
              >
                {demo.question}
                <ArrowRight aria-hidden="true" className={cn("size-4 shrink-0", !isActive && "invisible")} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="relative min-w-0 lg:h-[45rem]">
        {active.page}
        <div
          aria-live="polite"
          className={cn(
            "relative mx-2.5 -mt-15 flex flex-col gap-3.5 rounded-tray border border-line-strong bg-surface-elevated p-4 shadow-floating",
            "lg:absolute lg:right-0 lg:bottom-0 lg:mx-0 lg:mt-0 lg:w-96",
          )}
        >
          <DemoQuestion>{active.question}</DemoQuestion>
          {active.reply}
        </div>
      </div>
    </section>
  );
}
