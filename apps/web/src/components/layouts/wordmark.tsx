import Link from "next/link";

import { paths } from "@/config/paths";

export function Wordmark() {
  return (
    <Link
      href={paths.home.getHref()}
      aria-label="TutorMonkey home"
      className="text-lg leading-none font-semibold tracking-[-0.03em] text-fg"
    >
      tutormonkey
    </Link>
  );
}
