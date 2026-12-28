"use client";

import { useQueryClient } from "@tanstack/react-query";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";

import { actionErrorMessage } from "@/utils/error-message";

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
      try {
        const outcome = await action(input);
        setResult(outcome ?? {});
      } catch (error) {
        unstable_rethrow(error);
        setResult({ error: actionErrorMessage(error) });
      }
    });
  }

  return { isPending, result, run };
}
