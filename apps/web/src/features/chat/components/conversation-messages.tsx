"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { Message } from "@/types/api";
import { cn } from "@/utils/cn";

import type { useMessages } from "../api/get-messages";
import type { LiveReply } from "../hooks/use-chat-stream";
import { useLoadOlderMessages } from "../hooks/use-load-older-messages";
import type { TranscriptCard } from "../utils/transcript";
import { MessageList } from "./message-list";

const BOTTOM_TOLERANCE = 8;

type ConversationMessagesProps = {
  messagesQuery: ReturnType<typeof useMessages>;
  cards?: TranscriptCard[];
  liveReply: LiveReply | null;
  documentId: string;
  conversationId: string;
  renderMessageAction: (message: Message) => ReactNode;
};

export function ConversationMessages({
  messagesQuery,
  cards,
  liveReply,
  documentId,
  conversationId,
  renderMessageAction,
}: ConversationMessagesProps) {
  const scrollArea = useRef<HTMLDivElement>(null);
  const topMarker = useRef<HTMLDivElement>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const { data: messages, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = messagesQuery;
  const isReplying = liveReply !== null;
  const hasLoadFailed = messagesQuery.isError && !isFetchNextPageError;

  useLoadOlderMessages({
    scrollArea,
    topMarker,
    canLoad: hasNextPage && !messagesQuery.isFetching && !messagesQuery.isError,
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
    <div
      ref={scrollArea}
      onScroll={trackBottom}
      className={cn(
        "mx-4 flex min-h-24 flex-1 flex-col-reverse overflow-auto py-5 pr-3 sm:mx-6",
        "[mask-image:linear-gradient(to_bottom,transparent,black_1.25rem)]",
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
          <p role="alert" className="text-danger">
            Couldn’t load messages.{" "}
            <Button variant="link" onClick={() => messagesQuery.refetch()}>
              Retry messages
            </Button>
          </p>
        )}
        {isFetchingNextPage && (
          <p role="status" className="pb-6 text-fg-muted">
            Loading earlier messages…
          </p>
        )}
        {isFetchNextPageError && (
          <p role="alert" className="pb-6 text-danger">
            Couldn’t load earlier messages.{" "}
            <Button variant="link" onClick={() => fetchNextPage()}>
              Retry earlier messages
            </Button>
          </p>
        )}
        {messages && !hasLoadFailed && (
          <MessageList
            messages={messages}
            cards={cards}
            hasOlderMessages={hasNextPage}
            liveReply={liveReply}
            documentId={documentId}
            conversationId={conversationId}
            renderMessageAction={renderMessageAction}
          />
        )}
      </div>
    </div>
  );
}
