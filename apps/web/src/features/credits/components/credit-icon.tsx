"use client";

import { useCredits } from "../api/get-credits";
import { CreditLevelIcon } from "./credit-level-icon";

export function CreditIcon() {
  const creditsQuery = useCredits();
  if (!creditsQuery.data) {
    return null;
  }
  return <CreditLevelIcon balance={creditsQuery.data.chat} label="Chat credit" />;
}
