"use client";

import { useEffect, useRef, useState } from "react";

import { readChatEvents, type RequestStatus } from "./chat-events";
import type { Message } from "./types";
import type { ReaderPassage } from "@/features/reader/reader-context";
import { ApiError } from "@/lib/api/http";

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
};

export function useChatStream(conversationId: string, refresh: () => void) {
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<ActiveReply | null>(null);
  const [error, setError] = useState("");

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  async function send(
    question: string, model: string, selections: ReaderPassage[], current: ReaderPassage | null,
    onAccepted: () => void,
  ) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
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
          case "done":
            setReply((value) => value && { ...value, messageId: event.messageId, status: messageStatus[event.status] });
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

  return { reply, error, busy, send, stop: () => active.current?.abort() };
}
