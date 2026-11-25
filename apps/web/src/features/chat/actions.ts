"use server";

import { deleteConversation, saveConversation } from "./api";
import { runAuthenticatedAction } from "@/lib/api/authenticated-action";
import { isUuid } from "@/lib/utils";

export async function saveConversationAction(
  documentId: string, conversationId: string | null, value: string,
) {
  if (!isUuid(documentId) || (conversationId !== null && !isUuid(conversationId))) {
    return { ok: false, error: "Invalid conversation or document ID." } as const;
  }
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || [...title].length > 255 || /[\x00-\x1f\x7f]/.test(title)) {
    return { ok: false, error: "Use a title between 1 and 255 characters on one line." } as const;
  }
  return runAuthenticatedAction((token) => saveConversation(documentId, conversationId, title, token));
}

export async function deleteConversationAction(conversationId: string) {
  if (!isUuid(conversationId)) {
    return { ok: false, error: "Invalid conversation ID." } as const;
  }
  return runAuthenticatedAction((token) => deleteConversation(conversationId, token));
}
