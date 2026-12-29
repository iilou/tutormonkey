"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { notifyError } from "@/lib/notifications";
import type { Message } from "@/types/api";
import { errorMessage } from "@/utils/error-message";

import { getConversationsQueryOptions } from "../api/get-conversations";
import { getMessagesQueryOptions } from "../api/get-messages";
import { type RetryInput, retryReply } from "../api/retry-reply";
import { type ChatInput, streamReply } from "../api/stream-reply";
import type { ChatEvent, SavedReply } from "../utils/chat-events";

const RECHECK_AFTER_STOP_MS = 1500;

export type LiveReply = {
  question: string;
  content: string;
  questionId?: string;
};

type StreamOptions = {
  signal: AbortSignal;
  onEvent: (event: ChatEvent) => void;
};

export type ReplyCallbacks = {
  onSaved?: (reply: SavedReply, model: string) => void;
  onFinished?: () => void;
};

export function useChatStream(conversationId: string, { onSaved, onFinished }: ReplyCallbacks = {}) {
  const queryClient = useQueryClient();
  const activeRequest = useRef<AbortController | null>(null);
  const recheckTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isShown = useRef(true);
  const [liveReply, setLiveReply] = useState<LiveReply | null>(null);
  const [isSettling, setIsSettling] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      activeRequest.current?.abort();
      clearTimeout(recheckTimer.current);
    };
  }, []);

  function handleEvent(event: ChatEvent, model: string) {
    if (event.event === "delta") {
      setLiveReply((reply) => reply && { ...reply, content: reply.content + event.data.text });
    } else if (event.event === "notice") {
      setNotice(event.data.detail);
    } else if (event.event === "error") {
      notifyError(event.data.detail);
    } else {
      onSaved?.(event.data, model);
    }
  }

  function send(data: ChatInput) {
    const live = { question: data.question, content: "" };
    return run(live, data.model, (options) => streamReply({ conversationId, data, ...options }));
  }

  function retry(question: Message, data: RetryInput) {
    const live = { question: question.content, content: "", questionId: question.id };
    return run(live, data.model, (options) =>
      retryReply({ conversationId, questionId: question.id, data, ...options }),
    );
  }

  async function run(live: LiveReply, model: string, request: (options: StreamOptions) => Promise<void>) {
    if (activeRequest.current) {
      return;
    }
    const controller = new AbortController();
    activeRequest.current = controller;
    setLiveReply(live);
    setNotice("");

    try {
      await request({ signal: controller.signal, onEvent: (event) => handleEvent(event, model) });
    } catch (failure) {
      if (!controller.signal.aborted) {
        notifyError(errorMessage(failure));
      }
    } finally {
      activeRequest.current = null;
      setIsSettling(controller.signal.aborted);
      await refreshMessages();
      setLiveReply(null);
      onFinished?.();
      if (controller.signal.aborted && isShown.current) {
        recheckTimer.current = setTimeout(recheckAfterStop, RECHECK_AFTER_STOP_MS);
      }
    }
  }

  async function recheckAfterStop() {
    await refreshMessages();
    setIsSettling(false);
  }

  function refreshMessages() {
    queryClient.invalidateQueries({ queryKey: getConversationsQueryOptions().queryKey });
    return queryClient.invalidateQueries({ queryKey: getMessagesQueryOptions(conversationId).queryKey });
  }

  function stop() {
    activeRequest.current?.abort();
  }

  return { send, retry, stop, liveReply, isSettling, isStreaming: liveReply !== null, notice };
}
