"use client";

import type { ComponentProps } from "react";

import { ChatPanel } from "@/features/chat/components/chat-panel";
import { useActiveConversation } from "@/features/chat/hooks/use-active-conversation";

type DocumentChatProps = Omit<ComponentProps<typeof ChatPanel>, "conversation"> & {
  initialConversationId: string | null;
};

export function DocumentChat({ initialConversationId, ...panelProps }: DocumentChatProps) {
  const conversation = useActiveConversation(initialConversationId);

  return <ChatPanel {...panelProps} conversation={conversation} />;
}
