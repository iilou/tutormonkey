"use client";

import { ListChecks, Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import type { ActiveConversation } from "../hooks/use-active-conversation";
import { ConversationMenu } from "./conversation-menu";
import { ConversationTitleForm } from "./conversation-title-form";

type ConversationHeaderProps = {
  conversation: ActiveConversation;
  canStartQuiz: boolean;
  onStartQuiz?: () => void;
};

export function ConversationHeader({ conversation, canStartQuiz, onStartQuiz }: ConversationHeaderProps) {
  const [editing, setEditing] = useState<"create" | "rename" | null>(null);
  const { conversationsQuery, activeConversation, selectConversation } = conversation;

  return (
    <div className="shrink-0 px-4 pt-3 pb-2 sm:px-6">
      <div className="flex items-center justify-between gap-2">
        {activeConversation && (
          <ConversationMenu
            conversations={conversationsQuery.data ?? []}
            activeConversation={activeConversation}
            disabled={editing !== null}
            onSelect={selectConversation}
            onRename={() => setEditing("rename")}
            onDeleted={() => selectConversation("")}
          />
        )}
        {!activeConversation && <p className="text-fg-muted">No conversations yet.</p>}
        {!editing && (
          <div className="flex shrink-0 gap-2">
            {onStartQuiz && (
              <Button size="sm" variant="secondary" disabled={!canStartQuiz} onClick={onStartQuiz}>
                <ListChecks />
                Quiz me
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setEditing("create")}>
              <Plus />
              New chat
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <ConversationTitleForm
          mode={editing}
          conversation={activeConversation}
          onDone={(saved) => {
            if (saved) {
              selectConversation(saved.id);
            }
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
