type MembraneFigureProps = {
  variant: "phases" | "threshold";
  caption: string;
};

export function MembraneFigure({ variant, caption }: MembraneFigureProps) {
  return (
    <figure className="font-sans text-xs text-document-fg/65">
      <svg aria-hidden="true" viewBox="0 0 520 190" className="mb-1.5 w-full max-w-xl fill-current">
        {variant === "phases" && (
          <>
            <rect x="150" y="10" width="112" height="156" className="fill-document-fg/8" />
            <rect x="262" y="10" width="120" height="156" className="fill-document-fg/4" />
            <text x="157" y="184">Absolute</text>
            <text x="269" y="184">Relative</text>
          </>
        )}
        {variant === "threshold" && <text x="396" y="112">Threshold</text>}
        <g className="fill-none stroke-document-fg">
          <path d="M44 118H510" strokeDasharray="4 4" className="stroke-document-fg/30" />
          <path d="M44 10V166H510" />
          <path
            d="M44 140H120C142 140 146 124 154 112C170 80 174 24 190 24C210 24 222 112 246 144C264 166 310 154 350 143C372 140 400 140 508 140"
            strokeWidth="2.2"
          />
        </g>
        <text x="8" y="28">+30</text>
        <text x="8" y="122">−55</text>
        <text x="8" y="144">−70</text>
        <text x="452" y="184">Time (ms)</text>
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
