"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export function MainErrorFallback() {
  return (
    <div role="alert" className="mx-auto min-h-dvh max-w-[80rem] px-5 py-16 sm:px-8 lg:px-12">
      <EmptyState title="Something went wrong" headingLevel="h1">
        <Button variant="primary" onClick={() => window.location.reload()}>
          Reload the page
        </Button>
      </EmptyState>
    </div>
  );
}
