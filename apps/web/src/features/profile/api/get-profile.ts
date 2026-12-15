import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Profile } from "@/types/api";

const AVATAR_URL_LIFETIME_MS = 30 * 60 * 1000;

export function getProfile(): Promise<Profile> {
  return api.get("/profile");
}

export function getProfileQueryOptions() {
  return queryOptions({
    queryKey: ["profile"],
    queryFn: getProfile,
    staleTime: AVATAR_URL_LIFETIME_MS,
  });
}

type UseProfileOptions = {
  queryConfig?: QueryConfig<typeof getProfileQueryOptions>;
};

export function useProfile({ queryConfig }: UseProfileOptions = {}) {
  return useQuery({ ...getProfileQueryOptions(), ...queryConfig });
}
