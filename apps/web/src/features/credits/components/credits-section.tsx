"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";

import { useCredits } from "../api/get-credits";
import { DAILY_REFILL_USD, formatCredit } from "../utils/credit-level";
import { CreditBar } from "./credit-bar";

export function CreditsSection() {
  const creditsQuery = useCredits();

  return (
    <section aria-labelledby="credits-heading" className="flex flex-col gap-4 border-t border-line pt-6">
      <h2 id="credits-heading" className="flex gap-2 text-sm text-fg-muted">
        <span aria-hidden="true" className="tabular-nums">
          04
        </span>
        <span className="text-fg-secondary">Credits</span>
      </h2>
      {creditsQuery.isPending && <p className="text-sm text-fg-muted">Loading credits…</p>}
      {creditsQuery.isError && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{creditsQuery.error.message}</AlertDescription>
        </Alert>
      )}
      {creditsQuery.isSuccess && (
        <>
          <CreditMeter label="Chat" balance={creditsQuery.data.chat} cap={creditsQuery.data.cap} />
          <CreditMeter label="Indexing" balance={creditsQuery.data.indexing} cap={creditsQuery.data.cap} />
          <p className="text-sm text-fg-muted">
            Each refills by {formatCredit(DAILY_REFILL_USD)} at midnight UTC, up to {formatCredit(creditsQuery.data.cap)}.
          </p>
        </>
      )}
    </section>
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
