"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { notifyError } from "@/lib/notifications";
import { errorMessage } from "@/utils/error-message";

import { getConversationsQueryOptions } from "../api/get-conversations";
import { getMessagesQueryOptions } from "../api/get-messages";
import { type ChatEvent, type ChatInput, type SavedReply, streamReply } from "../api/stream-reply";

const RECHECK_AFTER_STOP_MS = 1500;

export type LiveReply = {
  question: string;
  content: string;
};

type ReplyCallbacks = {
  onReplySaved?: (reply: SavedReply, model: string) => void;
  onReplyFinished?: () => void;
};

export function useChatStream(conversationId: string, { onReplySaved, onReplyFinished }: ReplyCallbacks = {}) {
  const queryClient = useQueryClient();
  const activeRequest = useRef<AbortController | null>(null);
  const [liveReply, setLiveReply] = useState<LiveReply | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    return () => activeRequest.current?.abort();
  }, []);

  function handleEvent(event: ChatEvent, model: string) {
    if (event.event === "delta") {
      setLiveReply((reply) => reply && { ...reply, content: reply.content + event.data.text });
    } else if (event.event === "notice") {
      setNotice(event.data.detail);
    } else if (event.event === "error") {
      notifyError(event.data.detail);
    } else {
      onReplySaved?.(event.data, model);
    }
  }

  async function send(data: ChatInput) {
    if (activeRequest.current) {
      return;
    }
    const controller = new AbortController();
    activeRequest.current = controller;
    setLiveReply({ question: data.question, content: "" });
    setNotice("");

    try {
      await streamReply({
        conversationId,
        data,
        signal: controller.signal,
        onEvent: (event) => handleEvent(event, data.model),
      });
    } catch (failure) {
      if (!controller.signal.aborted) {
        notifyError(errorMessage(failure));
      }
    } finally {
      activeRequest.current = null;
      await refreshMessages();
      setLiveReply(null);
      onReplyFinished?.();
      if (controller.signal.aborted) {
        setTimeout(refreshMessages, RECHECK_AFTER_STOP_MS);
      }
    }
  }

  function refreshMessages() {
    queryClient.invalidateQueries({ queryKey: getConversationsQueryOptions().queryKey });
    return queryClient.invalidateQueries({ queryKey: getMessagesQueryOptions(conversationId).queryKey });
  }

  function stop() {
    activeRequest.current?.abort();
  }

  return { send, stop, liveReply, isStreaming: liveReply !== null, notice };
}
