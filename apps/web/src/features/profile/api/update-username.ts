import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Profile } from "@/types/api";

import { getProfileQueryOptions } from "./get-profile";

export function updateUsername(username: string): Promise<Profile> {
  return api.put("/profile/username", { username });
}

type UseUpdateUsernameOptions = {
  mutationConfig?: MutationConfig<typeof updateUsername>;
};

export function useUpdateUsername({ mutationConfig }: UseUpdateUsernameOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.setQueryData(getProfileQueryOptions().queryKey, args[0]);
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: updateUsername,
  });
}
