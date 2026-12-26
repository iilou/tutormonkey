import { type DefaultOptions, MutationCache, QueryClient, type UseMutationOptions } from "@tanstack/react-query";

import { notifyError } from "@/lib/notifications";
import { errorMessage } from "@/utils/error-message";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: { showsErrorInForm?: boolean };
  }
}

export const queryConfig = {
  queries: {
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 1000 * 60,
  },
} satisfies DefaultOptions;

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: queryConfig,
    mutationCache: new MutationCache({
      onError: (error, _variables, _onMutateResult, mutation) => {
        if (!mutation.meta?.showsErrorInForm) {
          notifyError(errorMessage(error));
        }
      },
    }),
  });
}

export type ApiFnReturnType<FnType extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<FnType>>;

export type QueryConfig<T extends (...args: never[]) => unknown> = Omit<ReturnType<T>, "queryKey" | "queryFn">;

export type MutationConfig<MutationFnType extends (...args: never[]) => Promise<unknown>> = UseMutationOptions<
  ApiFnReturnType<MutationFnType>,
  Error,
  Parameters<MutationFnType>[0]
>;
