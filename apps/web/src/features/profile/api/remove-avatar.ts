import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Profile } from "@/types/api";

import { getProfileQueryOptions } from "./get-profile";

export function removeAvatar(): Promise<Profile> {
  return api.delete("/profile/avatar");
}

type UseRemoveAvatarOptions = {
  mutationConfig?: MutationConfig<typeof removeAvatar>;
};

export function useRemoveAvatar({ mutationConfig }: UseRemoveAvatarOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.setQueryData(getProfileQueryOptions().queryKey, args[0]);
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: removeAvatar,
  });
}
