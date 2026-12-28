import { useQueryClient } from "@tanstack/react-query";

import { MESSAGES_QUERY_KEY } from "@/features/chat/api/get-messages";

export function useRefreshMessages() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: MESSAGES_QUERY_KEY });
}
