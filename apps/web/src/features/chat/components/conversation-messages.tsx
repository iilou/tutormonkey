"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import type { Message } from "@/types/api";
import { cn } from "@/utils/cn";

import type { useMessages } from "../api/get-messages";
import type { LiveReply } from "../hooks/use-chat-stream";
import { useLoadOlderMessages } from "../hooks/use-load-older-messages";
import { useReturnTarget } from "../hooks/use-return-target";
import { MessageList } from "./message-list";

const BOTTOM_TOLERANCE = 8;

export type ReturnTarget = {
  messageId: string;
  label: string;
};

type ConversationMessagesProps = {
  messagesQuery: ReturnType<typeof useMessages>;
  liveReply: LiveReply | null;
  returnTarget?: ReturnTarget | null;
  documentId: string;
  conversationId: string;
  renderMessageAction: (message: Message) => ReactNode;
  renderMessageAddon?: (message: Message) => ReactNode;
};

export function ConversationMessages({
  messagesQuery,
  liveReply,
  returnTarget = null,
  documentId,
  conversationId,
  renderMessageAction,
  renderMessageAddon,
}: ConversationMessagesProps) {
  const scrollArea = useRef<HTMLDivElement>(null);
  const topMarker = useRef<HTMLDivElement>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const { data: messages, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = messagesQuery;
  const isReplying = liveReply !== null;
  const hasQuiz = messages?.some((message) => message.has_quiz) ?? false;
  const canLoadOlder = hasNextPage && !messagesQuery.isFetching && !messagesQuery.isError;
  const hasLoadFailed = messagesQuery.isError && !isFetchNextPageError;

  useLoadOlderMessages({
    scrollArea,
    topMarker,
    canLoad: canLoadOlder,
    loadOlder: fetchNextPage,
  });
  const { isAway, goBack } = useReturnTarget({
    scrollArea,
    messageId: returnTarget?.messageId ?? null,
    isLoaded: messages?.some((message) => message.id === returnTarget?.messageId) ?? false,
    hasOlder: hasNextPage,
    canLoadOlder,
    loadOlder: fetchNextPage,
  });

  useLayoutEffect(() => {
    if (isReplying && scrollArea.current) {
      scrollArea.current.scrollTop = 0;
    }
  }, [isReplying]);

  function trackBottom() {
    const distanceFromBottom = Math.abs(scrollArea.current?.scrollTop ?? 0);
    setIsAtBottom(distanceFromBottom <= BOTTOM_TOLERANCE);
  }

  return (
    <div className="relative flex min-h-24 flex-1 flex-col">
      <div
        ref={scrollArea}
        onScroll={trackBottom}
        className={cn(
          "mx-4 flex min-h-0 flex-1 flex-col-reverse overflow-auto py-5 pr-3 [overflow-anchor:none] sm:mx-6",
          "[mask-image:linear-gradient(to_bottom,transparent,black_1.25rem)]",
          hasQuiz && "pb-12",
          isAtBottom && "[scrollbar-color:transparent_transparent]",
        )}
      >
        <div className="mb-auto">
          <div ref={topMarker} />
          {messagesQuery.isPending && (
            <p role="status" className="text-fg-muted">
              Loading messages…
            </p>
          )}
          {hasLoadFailed && (
            <LoadError message="Couldn’t load messages." onRetry={messagesQuery.refetch} />
          )}
          {isFetchingNextPage && (
            <p role="status" className="pb-6 text-fg-muted">
              Loading earlier messages…
            </p>
          )}
          {isFetchNextPageError && (
            <LoadError message="Couldn’t load earlier messages." onRetry={fetchNextPage} className="mb-6" />
          )}
          {messages && !hasLoadFailed && (
            <MessageList
              messages={messages}
              liveReply={liveReply}
              documentId={documentId}
              conversationId={conversationId}
              renderMessageAction={renderMessageAction}
              renderMessageAddon={renderMessageAddon}
            />
          )}
        </div>
      </div>
      {returnTarget && isAway && (
        <Button
          variant="pill"
          size="sm"
          className="absolute bottom-2 left-1/2 -translate-x-1/2"
          onClick={goBack}
        >
          {returnTarget.label}
        </Button>
      )}
    </div>
  );
}
