import type { ReactNode } from "react";

export const LIVE_TURN_ID = "live";

export function ChatTurn({ id, children }: { id: string; children: ReactNode }) {
  return (
    <li
      data-turn={id}
      tabIndex={-1}
      className="flex scroll-mt-6 flex-col gap-2.5 pb-7 outline-none not-first:border-t not-first:border-line not-first:pt-7 last:pb-0"
    >
      {children}
    </li>
  );
}
