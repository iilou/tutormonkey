import { Surface } from "@/components/ui/surface";
import { VerdictLabel } from "@/features/quiz/components/verdict-label";

import { PageKeycap } from "./page-keycap";
import { SectionTitle } from "./section-title";

const keyPoints = [
  { mark: "full", text: "Sodium channels are inactivated and can’t reopen." },
  { mark: "missing", text: "They recover once the membrane has repolarised." },
] as const;

export function QuizSection() {
  return (
    <section className="grid items-center gap-8 lg:grid-cols-[7fr_4fr] lg:gap-20">
      <Surface role="group" aria-label="Sample quiz question" padding="lg" className="flex flex-col gap-4">
        <div className="flex justify-between text-xs text-fg-muted">
          <span>Quiz: Pages 9–12</span>
          <span>3 of 3</span>
        </div>
        <p className="text-base text-fg">
          Why can’t a neuron fire again right after an action potential, and when can it?
        </p>
        <p>
          <span className="text-fg-muted">Your answer: </span>
          The sodium channels are inactivated so nothing can open them.
        </p>
        <VerdictLabel verdict="partial" />
        <ul role="list" aria-label="Key points" className="flex flex-col gap-3.5">
          {keyPoints.map((point) => (
            <li key={point.mark} className="border-t border-line pt-3.5">
              <VerdictLabel verdict={point.mark} />
              <p>
                {point.text} <PageKeycap page={12} />
              </p>
            </li>
          ))}
        </ul>
      </Surface>
      <SectionTitle title="Quizzes" detail="Marked point by point, with the page for each." />
    </section>
  );
}
