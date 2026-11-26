"use client";

import { useEffect, useRef, useState } from "react";

import { ApiError } from "@/lib/api/http";
import { useApiQuery } from "@/lib/api/use-api-query";
import type { Citation, DocumentPassage } from "@/lib/document-location";

import { readChatEvents, type RequestStatus } from "./chat-events";
import type { ConversationEntry, Message } from "./types";

const messageStatus: Record<RequestStatus, Message["status"]> = {
  reserved: "pending", running: "streaming", completed: "completed",
  failed: "failed", cancelled: "cancelled", interrupted: "cancelled",
};

type ActiveReply = {
  question: string;
  model: string;
  content: string;
  status: Message["status"];
  messageId: string | null;
  citations?: Citation[];
};

function isResponding(message: Message) {
  return message.status === "pending" || message.status === "streaming";
}

function displayMessages(persisted: Message[], reply: ActiveReply | null, savedReply: Message | undefined) {
  const liveReply: ConversationEntry | null = reply && (!savedReply || isResponding(savedReply))
    ? { kind: "live", message: {
      role: "assistant", content: reply.content, status: reply.status, model: reply.model, citations: reply.citations,
    } }
    : null;
  const entries = persisted.map((message): ConversationEntry =>
    liveReply && message === savedReply ? liveReply : { kind: "saved", message },
  );
  if (reply && liveReply && !savedReply) {
    entries.push({ kind: "live", message: { role: "user", content: reply.question, status: "completed" } }, liveReply);
  }
  return entries;
}

export function useConversationChat(conversationId: string) {
  const { result, refresh } = useApiQuery<Message[]>(`/api/conversations/${conversationId}/messages`);
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<ActiveReply | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const persisted = result.data ?? [];
  const savedReply = reply?.messageId ? persisted.find((message) => message.id === reply.messageId) : undefined;
  const awaitingReply = !!reply?.messageId && (!savedReply || isResponding(savedReply));
  const waiting = awaitingReply || persisted.some(isResponding);
  const canSubmit = !busy && !waiting && result.status === "ready";

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  useEffect(() => {
    if (busy || !waiting || result.status !== "ready") return;
    const timer = window.setTimeout(refresh, 1_500);
    return () => window.clearTimeout(timer);
  }, [busy, waiting, result, refresh]);

  async function send(
    question: string, model: string, selections: DocumentPassage[], current: DocumentPassage | null,
    onAccepted: () => void,
  ) {
    if (active.current || !canSubmit) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    setReply({ question, model, content: "", status: "pending", messageId: null });
    let started = false;
    let streamError = false;
    try {
      await readChatEvents(conversationId, crypto.randomUUID(), JSON.stringify({
        question, model, selections, current: selections.length > 0 ? null : current,
      }), controller.signal, (event) => {
        if (active.current !== controller) return;
        switch (event.kind) {
          case "start":
            started = true;
            onAccepted();
            setReply((value) => value && { ...value, messageId: event.messageId, status: messageStatus[event.status] });
            break;
          case "delta":
            setReply((value) => value && { ...value, content: value.content + event.text, status: "streaming" });
            break;
          case "error":
            streamError = true;
            setError(event.detail);
            break;
          case "notice":
            setNotice(event.detail);
            break;
          case "citations":
            setReply((value) => value && { ...value, citations: event.citations });
            break;
          case "done":
            setReply((value) => value && {
              ...value, messageId: event.messageId ?? value.messageId, status: messageStatus[event.status],
            });
            break;
        }
      });
    } catch (failure) {
      if (active.current !== controller) return;
      if (!streamError) {
        if (controller.signal.aborted) setError("Stopped receiving the reply. Checking saved history.");
        else if (failure instanceof ApiError) setError(failure.message);
        else setError("The connection closed. Check the conversation history before sending again.");
      }
      setReply((value) => started && value ? { ...value, status: "cancelled" } : null);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
        refresh();
      }
    }
  }

  return {
    status: result.status, hasHistory: result.data !== undefined,
    messages: displayMessages(persisted, reply, savedReply),
    error, notice, busy, waiting, canSubmit, send, retry: refresh, stop: () => active.current?.abort(),
  };
}
