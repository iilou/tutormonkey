import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { ChatModel } from "@/types/api";

export function getModels(): Promise<ChatModel[]> {
  return api.get("/models");
}

export function getModelsQueryOptions() {
  return queryOptions({
    queryKey: ["models"],
    queryFn: getModels,
  });
}

type UseModelsOptions = {
  queryConfig?: QueryConfig<typeof getModelsQueryOptions>;
};

export function useModels({ queryConfig }: UseModelsOptions = {}) {
  return useQuery({ ...getModelsQueryOptions(), ...queryConfig });
}
