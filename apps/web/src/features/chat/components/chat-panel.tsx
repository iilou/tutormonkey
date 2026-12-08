"use client";

import { ChevronDown, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { ConfirmModal } from "@/components/ui/modal";
import type { Conversation, Message, ReaderPassage } from "@/types/api";
import { formatRelativeTime } from "@/utils/format";

import { useDeleteConversation } from "../api/delete-conversation";
import { useConversations } from "../api/get-conversations";
import { useModels } from "../api/get-models";
import { ChatContextPreview } from "./chat-context-preview";
import { ConversationChat } from "./conversation-chat";
import { ConversationTitleForm } from "./conversation-title-form";
import { ModelSelect } from "./model-select";

type ChatPanelProps = {
  documentId: string;
  initialConversationId?: string | null;
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  onRemoveSelection: (passage: ReaderPassage) => void;
  renderMessageAction: (message: Message) => ReactNode;
};

export function ChatPanel({
  documentId,
  initialConversationId = null,
  selections,
  currentPassage,
  onRemoveSelection,
  renderMessageAction,
}: ChatPanelProps) {
  const conversationsQuery = useConversations();
  const modelsQuery = useModels();
  const [selectedConversationId, setSelectedConversationId] = useState(initialConversationId ?? "");
  const [selectedModelId, setSelectedModelId] = useState("");
  const [editing, setEditing] = useState<"create" | "rename" | null>(null);
  const [isPageExcluded, setIsPageExcluded] = useState(false);

  const conversations = conversationsQuery.data ?? [];
  const activeConversation = conversations.find((item) => item.id === selectedConversationId) ?? conversations[0];
  const models = modelsQuery.data ?? [];
  const selectedModel = models.find((item) => item.id === selectedModelId) ?? models[0];
  const isPageIncluded = currentPassage !== null && !isPageExcluded;
  const context = chooseContext(selections, currentPassage, isPageIncluded);

  let emptyModelLabel = "No models available";
  if (modelsQuery.isPending) {
    emptyModelLabel = "Loading models…";
  }

  const contextPreview = (
    <ChatContextPreview
      selections={selections}
      currentPassage={currentPassage}
      isPageIncluded={isPageIncluded}
      onRemove={onRemoveSelection}
      onTogglePage={() => setIsPageExcluded(!isPageExcluded)}
    />
  );
  const modelControl = (
    <ModelSelect models={models} selectedModel={selectedModel} onSelect={setSelectedModelId} emptyLabel={emptyModelLabel} />
  );

  return (
    <div className="flex min-h-0 flex-col lg:h-full">
      {conversationsQuery.isPending && (
        <p role="status" className="px-4 py-3 text-fg-muted sm:px-6">
          Loading conversations…
        </p>
      )}
      {conversationsQuery.isError && (
        <p role="alert" className="px-4 py-3 text-danger sm:px-6">
          Couldn’t load conversations.{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => conversationsQuery.refetch()}>
            Retry conversations
          </button>
        </p>
      )}
      {conversationsQuery.isSuccess && (
        <div className="shrink-0 px-4 pt-3 pb-2 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            {activeConversation && (
              <ConversationMenu
                conversations={conversations}
                activeConversation={activeConversation}
                disabled={editing !== null}
                onSelect={setSelectedConversationId}
                onRename={() => setEditing("rename")}
                onDeleted={() => setSelectedConversationId("")}
              />
            )}
            {!activeConversation && <p className="text-fg-muted">No conversations yet.</p>}
            {!editing && (
              <Button size="sm" variant="secondary" onClick={() => setEditing("create")}>
                <Plus />
                New chat
              </Button>
            )}
          </div>
          {editing && (
            <ConversationTitleForm
              mode={editing}
              conversation={activeConversation}
              onDone={(conversation) => {
                if (conversation) {
                  setSelectedConversationId(conversation.id);
                }
                setEditing(null);
              }}
            />
          )}
        </div>
      )}
      {activeConversation && (
        <ConversationChat
          key={activeConversation.id}
          conversationId={activeConversation.id}
          documentId={documentId}
          model={selectedModel}
          context={context}
          contextPreview={contextPreview}
          onSent={() => setIsPageExcluded(false)}
          modelControl={modelControl}
          renderMessageAction={renderMessageAction}
        />
      )}
      {!activeConversation && (
        <div className="mx-4 mt-4 mb-4 space-y-3 rounded-floating border border-line-strong bg-surface-elevated p-3 shadow-floating sm:mx-6 lg:mt-auto">
          {contextPreview}
          {modelControl}
        </div>
      )}
    </div>
  );
}

function ConversationMenu({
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
  const deleteConversation = useDeleteConversation({
    mutationConfig: {
      onSuccess: () => {
        setIsConfirmOpen(false);
        onDeleted();
      },
    },
  });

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
      {deleteConversation.error && (
        <p role="alert" className="mt-1 text-danger">
          {deleteConversation.error.message}
        </p>
      )}
      <ConfirmModal
        open={isConfirmOpen}
        title="Delete conversation?"
        message={`“${activeConversation.title}” and its messages are removed. This cannot be undone.`}
        confirmLabel="Delete"
        isPending={deleteConversation.isPending}
        onCancel={() => setIsConfirmOpen(false)}
        onConfirm={() => deleteConversation.mutate({ conversationId: activeConversation.id })}
      />
    </div>
  );
}

function chooseContext(selections: ReaderPassage[], currentPassage: ReaderPassage | null, isPageIncluded: boolean) {
  if (currentPassage && isPageIncluded) {
    return [currentPassage, ...selections];
  }
  return selections;
}
