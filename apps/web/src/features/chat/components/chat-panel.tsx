"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactNode, useState } from "react";
import { useForm } from "react-hook-form";

import { Icon } from "@/components/ui/icon";
import type { Conversation, DocumentLocation, Message, ReaderPassage } from "@/types/api";

import { conversationTitleSchema, type ConversationTitleInput, useCreateConversation } from "../api/create-conversation";
import { useDeleteConversation } from "../api/delete-conversation";
import { useConversations } from "../api/get-conversations";
import { useModels } from "../api/get-models";
import { useRenameConversation } from "../api/rename-conversation";
import { ChatContextPreview } from "./chat-context-preview";
import { ConversationChat } from "./conversation-chat";
import { ModelSelect } from "./model-select";

type ChatPanelProps = {
  documentId: string;
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  onRemoveSelection: (passage: ReaderPassage) => void;
  onGoToLocation: (location: DocumentLocation) => void;
  renderMessageAction: (message: Message) => ReactNode;
};

export function ChatPanel({
  documentId,
  selections,
  currentPassage,
  onRemoveSelection,
  onGoToLocation,
  renderMessageAction,
}: ChatPanelProps) {
  const conversationsQuery = useConversations({ documentId });
  const modelsQuery = useModels();
  const [selectedConversationId, setSelectedConversationId] = useState("");
  const [selectedModelId, setSelectedModelId] = useState("");
  const [editing, setEditing] = useState<"create" | "rename" | null>(null);

  const conversations = conversationsQuery.data ?? [];
  const activeConversation = conversations.find((item) => item.id === selectedConversationId) ?? conversations[0];
  const models = modelsQuery.data ?? [];
  const selectedModel = models.find((item) => item.id === selectedModelId) ?? models[0];
  const context = chooseContext(selections, currentPassage);

  const contextPreview = (
    <ChatContextPreview selections={selections} currentPassage={currentPassage} onRemove={onRemoveSelection} />
  );
  const modelControl = (
    <ModelSelect
      models={models}
      selectedModel={selectedModel}
      onSelect={setSelectedModelId}
      emptyLabel={modelsQuery.isPending ? "Loading models…" : "No models available"}
    />
  );

  return (
    <div className="flex min-h-0 flex-col text-sm lg:h-full">
      {conversationsQuery.isPending && (
        <p role="status" className="px-3 py-2 text-xs text-muted-foreground sm:px-4">
          Loading conversations…
        </p>
      )}
      {conversationsQuery.isError && (
        <div role="alert" className="mx-3 my-2 rounded-md bg-destructive-surface p-2 text-xs text-destructive sm:mx-4">
          Couldn’t load conversations.{" "}
          <button type="button" className="underline" onClick={() => conversationsQuery.refetch()}>
            Retry conversations
          </button>
        </div>
      )}
      {conversationsQuery.isSuccess && (
        <div className="shrink-0 space-y-0.5 border-b px-3 py-1 text-xs sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            {activeConversation ? (
              <div className="min-w-0 flex-1">
                <label className="sr-only" htmlFor="chat-conversation">
                  Conversation
                </label>
                <select
                  id="chat-conversation"
                  value={activeConversation.id}
                  disabled={editing !== null}
                  onChange={(event) => setSelectedConversationId(event.target.value)}
                  className="field min-h-7 w-full min-w-0 cursor-pointer bg-transparent px-1 text-xs font-medium hover:bg-secondary"
                >
                  {conversations.map((conversation) => (
                    <option key={conversation.id} value={conversation.id}>
                      {conversation.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-muted-foreground">No conversations yet.</p>
            )}
            {!editing && (
              <button
                type="button"
                className="button min-h-7 gap-1 px-1.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                onClick={() => setEditing("create")}
              >
                <Icon name="plus" size={13} />
                New conversation
              </button>
            )}
          </div>
          {editing ? (
            <ConversationTitleForm
              documentId={documentId}
              mode={editing}
              conversation={activeConversation}
              onDone={(conversation) => {
                if (conversation) {
                  setSelectedConversationId(conversation.id);
                }
                setEditing(null);
              }}
            />
          ) : (
            activeConversation && (
              <ConversationActions
                documentId={documentId}
                conversation={activeConversation}
                onRename={() => setEditing("rename")}
                onDeleted={() => setSelectedConversationId("")}
              />
            )
          )}
        </div>
      )}
      {activeConversation ? (
        <ConversationChat
          key={activeConversation.id}
          conversationId={activeConversation.id}
          documentId={documentId}
          model={selectedModel}
          context={context}
          contextPreview={contextPreview}
          modelControl={modelControl}
          onGoToLocation={onGoToLocation}
          renderMessageAction={renderMessageAction}
        />
      ) : (
        <div className="mx-4 mt-4 mb-3 space-y-2 rounded-xl border bg-card p-3 sm:mx-5 lg:mt-auto">
          {contextPreview}
          {modelControl}
        </div>
      )}
    </div>
  );
}

function ConversationTitleForm({
  documentId,
  mode,
  conversation,
  onDone,
}: {
  documentId: string;
  mode: "create" | "rename";
  conversation: Conversation | undefined;
  onDone: (conversation: Conversation | null) => void;
}) {
  const form = useForm<ConversationTitleInput>({
    resolver: zodResolver(conversationTitleSchema),
    defaultValues: { title: mode === "rename" ? (conversation?.title ?? "") : "" },
  });
  const createConversation = useCreateConversation({ mutationConfig: { onSuccess: onDone } });
  const renameConversation = useRenameConversation({ mutationConfig: { onSuccess: onDone } });
  const isSaving = createConversation.isPending || renameConversation.isPending;
  const saveError = createConversation.error ?? renameConversation.error;
  const titleError = form.formState.errors.title?.message;

  function save(data: ConversationTitleInput) {
    if (mode === "create") {
      createConversation.mutate({ documentId, data });
    } else if (conversation) {
      renameConversation.mutate({ conversationId: conversation.id, data });
    }
  }

  return (
    <form onSubmit={form.handleSubmit(save)} className="space-y-1 py-1">
      <label className="block font-medium" htmlFor="conversation-title">
        Conversation title
      </label>
      <input
        id="conversation-title"
        disabled={isSaving}
        autoFocus
        className="field min-h-7 w-full text-xs"
        {...form.register("title")}
      />
      <div className="flex flex-wrap gap-1.5">
        <button type="submit" className="button button-primary min-h-7 px-2 text-xs" disabled={isSaving}>
          {mode === "create" ? "Create conversation" : "Save title"}
        </button>
        <button
          type="button"
          className="button button-secondary min-h-7 px-2 text-xs"
          disabled={isSaving}
          onClick={() => onDone(null)}
        >
          Cancel
        </button>
      </div>
      {titleError && <p className="text-destructive">{titleError}</p>}
      {saveError && (
        <p role="alert" className="text-destructive">
          {saveError.message}
        </p>
      )}
    </form>
  );
}

function ConversationActions({
  documentId,
  conversation,
  onRename,
  onDeleted,
}: {
  documentId: string;
  conversation: Conversation;
  onRename: () => void;
  onDeleted: () => void;
}) {
  const deleteConversation = useDeleteConversation({ mutationConfig: { onSuccess: onDeleted } });

  function confirmAndDelete() {
    const confirmed = window.confirm(`Delete “${conversation.title}” and its messages?`);
    if (confirmed) {
      deleteConversation.mutate({ documentId, conversationId: conversation.id });
    }
  }

  return (
    <div className="flex flex-wrap gap-x-1">
      <button
        type="button"
        className="button min-h-6 px-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
        onClick={onRename}
      >
        Rename conversation
      </button>
      <button
        type="button"
        className="button min-h-6 px-1 text-xs text-muted-foreground hover:bg-destructive-surface hover:text-destructive"
        disabled={deleteConversation.isPending}
        onClick={confirmAndDelete}
      >
        Delete conversation
      </button>
      {deleteConversation.error && (
        <p role="alert" className="text-destructive">
          {deleteConversation.error.message}
        </p>
      )}
    </div>
  );
}

function chooseContext(selections: ReaderPassage[], currentPassage: ReaderPassage | null) {
  if (selections.length > 0) {
    return selections;
  }
  if (currentPassage) {
    return [currentPassage];
  }
  return [];
}
