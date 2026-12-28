"use client";

import { LoadError } from "@/components/ui/load-error";
import { SectionCard } from "@/components/ui/section-card";

import { useCredits } from "../api/get-credits";
import { DAILY_REFILL_USD, formatCredit } from "../utils/credit-level";
import { CreditBar } from "./credit-bar";

export function CreditsSection() {
  const creditsQuery = useCredits();

  return (
    <SectionCard title="Credits">
      {creditsQuery.isPending && <p className="text-sm text-fg-muted">Loading credits…</p>}
      {creditsQuery.isError && !creditsQuery.data && (
        <LoadError message="Couldn’t load your credits." onRetry={creditsQuery.refetch} />
      )}
      {creditsQuery.data && (
        <>
          <CreditMeter label="Chat" balance={creditsQuery.data.chat} cap={creditsQuery.data.cap} />
          <CreditMeter label="Indexing" balance={creditsQuery.data.indexing} cap={creditsQuery.data.cap} />
          <p className="text-sm text-fg-muted">
            Each refills by {formatCredit(DAILY_REFILL_USD)} at midnight UTC, up to {formatCredit(creditsQuery.data.cap)}.
          </p>
        </>
      )}
    </SectionCard>
  );
}

function CreditMeter({ label, balance, cap }: { label: string; balance: number; cap: number }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span>{label}</span>
        <span className="text-fg-muted tabular-nums">
          {formatCredit(balance)} of {formatCredit(cap)}
        </span>
      </div>
      <CreditBar label={`${label} credit`} balance={balance} cap={cap} />
    </div>
  );
}
