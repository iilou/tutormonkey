import { useState } from "react";

import { useConversations } from "../api/get-conversations";

export function useActiveConversation(initialConversationId: string | null) {
  const conversationsQuery = useConversations();
  const [selectedConversationId, setSelectedConversationId] = useState(initialConversationId ?? "");
  const conversations = conversationsQuery.data ?? [];
  const activeConversation = conversations.find((item) => item.id === selectedConversationId) ?? conversations[0];

  return { conversationsQuery, activeConversation, selectConversation: setSelectedConversationId };
}

export type ActiveConversation = ReturnType<typeof useActiveConversation>;
