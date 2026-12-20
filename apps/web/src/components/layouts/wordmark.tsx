import Link from "next/link";

import { paths } from "@/config/paths";

export function Wordmark() {
  return (
    <Link
      href={paths.home.getHref()}
      aria-label="TutorMonkey home"
      className="inline-flex items-center gap-2 rounded-control font-display text-[15px] leading-none font-semibold tracking-[-0.04em]"
    >
      <WordmarkGlyph />
      <span aria-hidden="true" className="max-sm:hidden">
        <span className="text-fg-secondary">tutor</span>
        <span className="text-fg">monkey</span>
      </span>
    </Link>
  );
}

function WordmarkGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 shrink-0">
      <defs>
        <linearGradient id="wordmark-glyph-fill" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" style={{ stopColor: "var(--headline-to)" }} />
          <stop offset="100%" style={{ stopColor: "var(--headline-from)" }} />
        </linearGradient>
      </defs>
      <circle cx="3.5" cy="9" r="3" fill="url(#wordmark-glyph-fill)" opacity="0.6" />
      <circle cx="16.5" cy="9" r="3" fill="url(#wordmark-glyph-fill)" opacity="0.6" />
      <circle cx="10" cy="10.5" r="7.5" fill="url(#wordmark-glyph-fill)" />
      <g fill="var(--bg)" opacity="0.82">
        <circle cx="8" cy="10" r="2.6" />
        <circle cx="12" cy="10" r="2.6" />
        <ellipse cx="10" cy="13.6" rx="4.4" ry="3" />
      </g>
    </svg>
  );
}
