import type { ReactNode } from "react";

import { MembraneFigure } from "./membrane-figure";

export function RefractoryPage({ isHighlighted = false }: { isHighlighted?: boolean }) {
  const passage =
    "During the absolute refractory period, sodium channels are inactivated and cannot reopen, so no stimulus can trigger a second action potential.";

  return (
    <SamplePage number={12} title="The refractory period">
      <p>After an action potential, the membrane passes through two phases before it responds normally again.</p>
      <MembraneFigure
        variant="phases"
        caption="Figure 6.4. Membrane potential in mV during and after a single action potential."
      />
      <p>
        {isHighlighted ? <Highlight>{passage}</Highlight> : passage} They recover only once the membrane has
        repolarised.
      </p>
      <p>
        In the relative refractory period some potassium channels are still open. A second action potential is possible,
        but it takes a stronger stimulus.
      </p>
      <p>Because the patch of axon behind the signal is refractory, the action potential travels in one direction.</p>
    </SamplePage>
  );
}

export function ThresholdPage() {
  return (
    <SamplePage number={9} title="Threshold">
      <p>
        A small depolarisation fades as potassium leaves the cell. A larger one opens enough sodium channels to keep
        itself going.
      </p>
      <MembraneFigure variant="threshold" caption="Figure 6.2. Crossing threshold, in mV." />
      <p>
        <Highlight>
          Once the membrane reaches about −55 mV, sodium entry opens more sodium channels, and the action potential runs
          to its full height.
        </Highlight>
      </p>
      <p>A stronger stimulus does not make a taller action potential. It makes them more frequent.</p>
    </SamplePage>
  );
}

function SamplePage({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={`Sample lecture, page ${number}`}
      className="h-[29rem] overflow-hidden rounded-cover hairline border-line bg-document px-6 py-7 text-document-fg sm:px-12 sm:h-[41rem] sm:py-11 lg:w-[88%]"
    >
      <div className="mb-6 flex justify-between text-xs text-document-fg/65">
        <span>Lecture 6: Action potentials</span>
        <span>{number}</span>
      </div>
      <p className="mb-3 font-display text-2xl font-semibold tracking-[-0.02em]">{title}</p>
      <div className="space-y-3 font-serif text-[0.8125rem] leading-5 sm:text-[0.90625rem] sm:leading-6">{children}</div>
    </div>
  );
}

function Highlight({ children }: { children: ReactNode }) {
  return <mark className="bg-document-highlight box-decoration-clone text-document-fg">{children}</mark>;
}
