import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Credits } from "@/types/api";

export function getCredits(): Promise<Credits> {
  return api.get("/credits");
}

export function getCreditsQueryOptions() {
  return queryOptions({
    queryKey: ["credits"],
    queryFn: getCredits,
  });
}

type UseCreditsOptions = {
  queryConfig?: QueryConfig<typeof getCreditsQueryOptions>;
};

export function useCredits({ queryConfig }: UseCreditsOptions = {}) {
  return useQuery({ ...getCreditsQueryOptions(), ...queryConfig });
}
