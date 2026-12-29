import { cn } from "@/utils/cn";

import { MembraneFigure } from "./membrane-figure";

export function SamplePage({ isHighlighted }: { isHighlighted: boolean }) {
  return (
    <div
      role="group"
      aria-label="Sample lecture, page 12"
      className="mx-auto max-w-2xl rounded-t-cover bg-document px-5 py-6 text-document-fg sm:px-12 sm:py-8 lg:min-h-full"
    >
      <div className="mb-5 flex justify-between text-xs text-document-fg/65">
        <span>Lecture 6: Action potentials</span>
        <span>12</span>
      </div>
      <p className="mb-4 font-display text-2xl font-semibold tracking-[-0.02em]">The refractory period</p>
      <MembraneFigure />
      <p className="mt-5 font-serif text-[0.90625rem] leading-6">
        <mark className={cn("bg-transparent box-decoration-clone text-document-fg", isHighlighted && "bg-document-highlight")}>
          During the absolute refractory period, sodium channels are inactivated and cannot reopen.
        </mark>{" "}
        They recover only once the membrane has repolarised.
      </p>
      <p className="mt-3 font-serif text-[0.90625rem] leading-6 max-lg:hidden">
        In the relative refractory period some potassium channels are still open. A second action potential is possible,
        but it takes a stronger stimulus.
      </p>
    </div>
  );
}
