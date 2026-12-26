"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { FormActions } from "@/components/ui/form-actions";
import { FormError } from "@/components/ui/form-error";
import { FormField } from "@/components/ui/form-field";
import type { Conversation } from "@/types/api";

import { conversationTitleSchema, type ConversationTitleInput, useCreateConversation } from "../api/create-conversation";
import { useRenameConversation } from "../api/rename-conversation";

export function ConversationTitleForm({
  mode,
  conversation,
  onDone,
}: {
  mode: "create" | "rename";
  conversation: Conversation | undefined;
  onDone: (conversation: Conversation | null) => void;
}) {
  let defaultTitle = "";
  let submitLabel = "Create chat";
  if (mode === "rename") {
    defaultTitle = conversation?.title ?? "";
    submitLabel = "Save title";
  }
  const form = useForm<ConversationTitleInput>({
    resolver: zodResolver(conversationTitleSchema),
    defaultValues: { title: defaultTitle },
  });
  const mutationConfig = { onSuccess: onDone, meta: { showsErrorInForm: true } };
  const createConversation = useCreateConversation({ mutationConfig });
  const renameConversation = useRenameConversation({ mutationConfig });
  const isSaving = createConversation.isPending || renameConversation.isPending;
  const saveError = createConversation.error ?? renameConversation.error;
  const titleError = form.formState.errors.title?.message;

  function save(data: ConversationTitleInput) {
    if (mode === "create") {
      createConversation.mutate({ data });
      return;
    }
    if (conversation) {
      renameConversation.mutate({ conversationId: conversation.id, data });
    }
  }

  return (
    <form onSubmit={form.handleSubmit(save)} className="flex flex-col gap-3 py-2">
      <FormField
        id="conversation-title"
        label="Chat title"
        error={titleError}
        disabled={isSaving}
        autoFocus
        {...form.register("title")}
      />
      <FormError message={saveError?.message} />
      <FormActions
        submitLabel={submitLabel}
        isSubmitDisabled={isSaving}
        isCancelDisabled={isSaving}
        onCancel={() => onDone(null)}
      />
    </form>
  );
}
