import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { getConversationsQueryOptions } from "@/features/chat/api/get-conversations";
import { getModelsQueryOptions } from "@/features/chat/api/get-models";
import { getBookmarkQueryOptions } from "@/features/reader/api/get-bookmark";
import { getContentUrlQueryOptions } from "@/features/reader/api/get-content-url";

import { readStoredChatOpen } from "./use-side-panel";

export function usePrefetchWorkspace(documentId: string, opensChat: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    void queryClient.prefetchQuery(getContentUrlQueryOptions(documentId));
    void queryClient.prefetchQuery(getBookmarkQueryOptions(documentId));
    if (opensChat || readStoredChatOpen()) {
      void queryClient.prefetchQuery(getConversationsQueryOptions());
      void queryClient.prefetchQuery(getModelsQueryOptions());
      void importSidePanel();
    }
  }, [queryClient, documentId, opensChat]);
}

export function importSidePanel() {
  return import("./document-side-panel");
}
