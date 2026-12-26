"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, useTransition } from "react";

import type { AuthResult } from "../schemas";

export type AuthAction<Input> = {
  isPending: boolean;
  result: AuthResult;
  run: (input: Input) => void;
};

export function useAuthAction<Input>(action: (input: Input) => Promise<AuthResult>): AuthAction<Input> {
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<AuthResult>({});

  function run(input: Input) {
    queryClient.clear();
    startTransition(async () => {
      const outcome = await action(input);
      setResult(outcome ?? {});
    });
  }

  return { isPending, result, run };
}
