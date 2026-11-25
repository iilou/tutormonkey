import "server-only";

import type { ChatModel, Conversation, Message } from "./types";
import { fetchServerApi, fetchServerStream } from "@/lib/api/server";

const collection = (id: string) => `/documents/${encodeURIComponent(id)}/conversations` as const;
const conversation = (id: string) => `/conversations/${encodeURIComponent(id)}` as const;

export function fetchConversations(documentId: string, accessToken: string, signal: AbortSignal) {
  return fetchServerApi<Conversation[]>(collection(documentId), { accessToken, signal });
}

export function fetchMessages(conversationId: string, accessToken: string, signal: AbortSignal) {
  return fetchServerApi<Message[]>(`${conversation(conversationId)}/messages`, { accessToken, signal });
}

export function fetchModels(accessToken: string, signal: AbortSignal) {
  return fetchServerApi<ChatModel[]>("/models", { accessToken, signal });
}

export function streamChat(
  conversationId: string, key: string, body: string, accessToken: string, signal: AbortSignal,
) {
  return fetchServerStream(`${conversation(conversationId)}/messages/stream`, {
    method: "POST", body, accessToken, signal, timeoutMs: 65_000,
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
  });
}

export function saveConversation(
  documentId: string, conversationId: string | null, title: string, accessToken: string,
) {
  return fetchServerApi<Conversation>(conversationId ? conversation(conversationId) : collection(documentId), {
    accessToken,
    method: conversationId ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
}

export function deleteConversation(conversationId: string, accessToken: string) {
  return fetchServerApi<void>(conversation(conversationId), { accessToken, method: "DELETE" });
}
