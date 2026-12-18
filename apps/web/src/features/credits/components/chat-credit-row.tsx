"use client";

import { useCredits } from "../api/get-credits";
import { formatCredit } from "../utils/credit-level";
import { CreditBar } from "./credit-bar";
import { CreditLevelIcon } from "./credit-level-icon";

export function ChatCreditRow() {
  const creditsQuery = useCredits();
  if (!creditsQuery.data) {
    return null;
  }
  const { chat, cap } = creditsQuery.data;

  return (
    <div role="group" aria-label="Chat credit" className="col-span-full grid grid-cols-subgrid items-center gap-y-2 p-2 text-sm">
      <span className="flex">
        <CreditLevelIcon balance={chat} label="Chat credit" />
      </span>
      <span>Chat credit</span>
      <span className="text-xs text-fg-muted tabular-nums">{formatCredit(chat)}</span>
      <CreditBar label="Chat credit" balance={chat} cap={cap} className="col-span-full" />
    </div>
  );
}
