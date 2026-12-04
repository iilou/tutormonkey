"use client";

import { useState, useTransition } from "react";

import type { AuthResult } from "../schemas";

export function useAuthAction<Input>(action: (input: Input) => Promise<AuthResult>) {
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<AuthResult>({});

  function run(input: Input) {
    startTransition(async () => {
      const outcome = await action(input);
      setResult(outcome ?? {});
    });
  }

  return { isPending, result, run };
}
