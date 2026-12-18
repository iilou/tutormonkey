"use client";

import { useCredits } from "../api/get-credits";
import { formatCredit } from "../utils/credit-level";
import { CreditLevelIcon } from "./credit-level-icon";

export function CreditRow() {
  const creditsQuery = useCredits();
  if (!creditsQuery.data) {
    return null;
  }
  const { chat } = creditsQuery.data;

  return (
    <div role="group" aria-label="Credit" className="col-span-full grid h-8 grid-cols-subgrid items-center px-2 text-sm">
      <span className="flex">
        <CreditLevelIcon balance={chat} />
      </span>
      <span>Credit</span>
      <span className="justify-self-end text-xs text-fg-muted tabular-nums">{formatCredit(chat)}</span>
    </div>
  );
}
