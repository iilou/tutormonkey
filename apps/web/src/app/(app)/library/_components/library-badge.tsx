"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { useConversations } from "@/features/chat/api/get-conversations";
import { useDocuments } from "@/features/library/api/get-documents";
import type { Conversation } from "@/types/api";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function LibraryBadge() {
  const documentsQuery = useDocuments();
  const conversationsQuery = useConversations();
  const [now] = useState(() => Date.now());
  if (!documentsQuery.data) {
    return <Badge aria-hidden="true" className="invisible">…</Badge>;
  }

  const parts = [plural(documentsQuery.data.length, "document")];
  if (conversationsQuery.data) {
    const recentChats = countRecent(conversationsQuery.data, now);
    parts.push(`${plural(recentChats, "chat")} this week`);
  }

  return <Badge>{parts.join(" · ")}</Badge>;
}

export function countRecent(conversations: Conversation[], now: number) {
  const weekAgo = now - WEEK_MS;
  return conversations.filter((conversation) => Date.parse(conversation.last_activity_at) >= weekAgo).length;
}

function plural(count: number, noun: string) {
  if (count === 1) {
    return `1 ${noun}`;
  }
  return `${count} ${noun}s`;
}
