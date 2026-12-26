"use client";

import { buttonStyles } from "@/components/ui/button";

import { useCredits } from "../api/get-credits";
import { formatCredit } from "../utils/credit-level";
import { CreditLevelIcon } from "./credit-level-icon";

export function CreditPill() {
  const creditsQuery = useCredits();
  if (!creditsQuery.data) {
    return null;
  }
  const balance = formatCredit(creditsQuery.data.chat);

  return (
    <p
      title="Chat credit"
      className={buttonStyles({
        variant: "secondary",
        size: "lg",
        className: "cursor-default gap-1.5 px-3.5 font-normal tabular-nums hover:bg-surface hover:text-fg-secondary max-sm:hidden",
      })}
    >
      <CreditLevelIcon balance={creditsQuery.data.chat} />
      <span className="sr-only">Chat credit</span>
      {balance}
    </p>
  );
}
