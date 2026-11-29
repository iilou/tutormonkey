"use client";

import { Button } from "@/components/ui/button";

export function MainErrorFallback() {
  return (
    <div role="alert" className="flex min-h-dvh flex-col items-start gap-4 px-8 py-16">
      <h2 className="text-xl tracking-[-0.02em]">Something went wrong.</h2>
      <Button variant="primary" onClick={() => window.location.reload()}>
        Reload the page
      </Button>
    </div>
  );
}
