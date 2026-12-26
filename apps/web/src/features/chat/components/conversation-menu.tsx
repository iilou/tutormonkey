"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { Menu, type MenuItem } from "@/components/ui/menu";
import { ConfirmModal } from "@/components/ui/modal";
import type { Conversation } from "@/types/api";
import { formatRelativeTime } from "@/utils/format";

import { useDeleteConversation } from "../api/delete-conversation";

export function ConversationMenu({
  conversations,
  activeConversation,
  disabled,
  onSelect,
  onRename,
  onDeleted,
}: {
  conversations: Conversation[];
  activeConversation: Conversation;
  disabled: boolean;
  onSelect: (conversationId: string) => void;
  onRename: () => void;
  onDeleted: () => void;
}) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const deleteConversation = useDeleteConversation({ mutationConfig: { onSuccess: onDeleted } });

  function deleteConfirmed() {
    setIsConfirmOpen(false);
    deleteConversation.mutate({ conversationId: activeConversation.id });
  }

  const conversationItems: MenuItem[] = conversations.map((conversation) => ({
    label: conversation.title,
    detail: formatRelativeTime(conversation.last_activity_at),
    checked: conversation.id === activeConversation.id,
    onSelect: () => onSelect(conversation.id),
  }));
  const items: MenuItem[] = [
    ...conversationItems,
    { label: "Rename conversation", onSelect: onRename },
    { label: "Delete conversation", danger: true, onSelect: () => setIsConfirmOpen(true) },
  ];

  return (
    <div className="flex min-w-0 flex-1 flex-col items-start">
      <Menu
        items={items}
        disabled={disabled}
        triggerLabel={`Conversation: ${activeConversation.title}`}
        className="-ml-2 max-w-full text-fg"
        trigger={
          <>
            <span className="truncate">{activeConversation.title}</span>
            <ChevronDown className="text-fg-muted" />
          </>
        }
      />
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete conversation?"
        message={`“${activeConversation.title}” and its messages are removed. This cannot be undone.`}
        confirmLabel="Delete"
        isPending={deleteConversation.isPending}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={deleteConfirmed}
      />
    </div>
  );
}
