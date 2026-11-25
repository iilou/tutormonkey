"use server";

import { deleteConversation, saveConversation } from "./api";
import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";

async function runConversationAction<T>(action: (token: string) => Promise<T>) {
  const session = await getVerifiedSession({ writable: true });
  if (!session) {
    return { ok: false, error: "Your session expired. Sign in and try again." } as const;
  }
  try {
    return { ok: true, data: await action(session.accessToken) } as const;
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message } as const;
    }
    throw error;
  }
}

function isId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
}

export async function saveConversationAction(
  documentId: string, conversationId: string | null, value: string,
) {
  if (!isId(documentId) || (conversationId !== null && !isId(conversationId))) {
    return { ok: false, error: "Invalid conversation or document ID." } as const;
  }
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || [...title].length > 255 || /[\x00-\x1f\x7f]/.test(title)) {
    return { ok: false, error: "Use a title between 1 and 255 characters on one line." } as const;
  }
  return runConversationAction((token) => saveConversation(documentId, conversationId, title, token));
}

export async function deleteConversationAction(conversationId: string) {
  if (!isId(conversationId)) {
    return { ok: false, error: "Invalid conversation ID." } as const;
  }
  return runConversationAction((token) => deleteConversation(conversationId, token));
}
