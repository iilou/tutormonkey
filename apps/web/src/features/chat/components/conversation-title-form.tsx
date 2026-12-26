"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FieldError, FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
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
  let submitLabel = "Create conversation";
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
    <form onSubmit={form.handleSubmit(save)} className="space-y-2 py-2">
      <label className="sr-only" htmlFor="conversation-title">
        Conversation title
      </label>
      <Input
        id="conversation-title"
        variant="underline"
        glyph="#"
        placeholder="Conversation title"
        disabled={isSaving}
        autoFocus
        {...form.register("title")}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
          {submitLabel}
        </Button>
        <Button variant="ghost" size="sm" disabled={isSaving} onClick={() => onDone(null)}>
          Cancel
        </Button>
      </div>
      <FieldError message={titleError} />
      <FormError message={saveError?.message} />
    </form>
  );
}
