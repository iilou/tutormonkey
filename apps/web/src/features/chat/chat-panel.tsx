"use client";

import { type FormEvent, type ReactNode, useState, useTransition } from "react";

import { deleteConversationAction, saveConversationAction } from "./actions";
import { ChatContextPreview } from "./chat-context-preview";
import { ConversationChat } from "./conversation-chat";
import { ModelSelect, useModelSelection } from "./model-select";
import type { Conversation, Message } from "./types";
import type { DocumentPassage, NavigateToSource } from "@/lib/document-location";
import { Icon } from "@/components/ui/icon";
import { useApiQuery } from "@/lib/api/use-api-query";

export function ChatPanel({ documentId, selections, current, onRemove, onNavigate, renderMessageAction }: {
  documentId: string;
  selections: DocumentPassage[];
  current: DocumentPassage | null;
  onRemove: (passage: DocumentPassage) => void;
  onNavigate: NavigateToSource;
  renderMessageAction: (message: Message) => ReactNode;
}) {
  const { result, update, refresh: retry } = useApiQuery<Conversation[]>(`/api/documents/${documentId}/conversations`);
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState<"create" | "rename" | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const modelSelection = useModelSelection();
  const conversations = result.status === "ready" ? result.data : [];
  const active = conversations.find((conversation) => conversation.id === selected) ?? conversations[0];
  const contextPreview = <ChatContextPreview selections={selections} current={current} onRemove={onRemove} />;
  const modelControl = <ModelSelect {...modelSelection} />;

  function edit(mode: "create" | "rename") {
    setEditing(mode);
    setTitle(mode === "rename" ? (active?.title ?? "") : "");
    setError("");
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !editing) return;
    const conversationId = editing === "rename" ? active?.id : null;
    if (conversationId === undefined) return;
    setError("");
    startTransition(async () => {
      try {
        const outcome = await saveConversationAction(documentId, conversationId, title);
        if (!outcome.ok) {
          setError(outcome.error);
          return;
        }
        const saved = outcome.data;
        update((list) => [saved, ...list.filter((conversation) => conversation.id !== saved.id)]);
        setSelected(saved.id);
        setEditing(null);
      } catch {
        setError("Couldn’t save the conversation. Try again.");
      }
    });
  }

  function remove() {
    if (pending || !active || !window.confirm(`Delete “${active.title}” and its messages?`)) return;
    const id = active.id;
    setError("");
    startTransition(async () => {
      try {
        const outcome = await deleteConversationAction(id);
        if (!outcome.ok) {
          setError(outcome.error);
          return;
        }
        update((list) => list.filter((conversation) => conversation.id !== id));
        setSelected("");
      } catch {
        setError("Couldn’t delete the conversation. Try again.");
      }
    });
  }

  return (
    <div className="flex min-h-0 flex-col text-sm lg:h-full">
      {result.status === "loading" && <p role="status" className="px-3 py-2 text-xs text-muted-foreground sm:px-4">Loading conversations…</p>}
      {result.status === "error" && (
        <div role="alert" className="mx-3 my-2 rounded-md bg-destructive-surface p-2 text-xs text-destructive sm:mx-4">
          Couldn’t load conversations.{" "}
          <button type="button" className="underline" onClick={retry}>Retry conversations</button>
        </div>
      )}
      {result.status === "ready" && (
        <div className="shrink-0 space-y-0.5 border-b px-3 py-1 text-xs sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            {active ? (
              <div className="min-w-0 flex-1">
                <label className="sr-only" htmlFor="chat-conversation">Conversation</label>
                <select
                  id="chat-conversation"
                  value={active.id}
                  disabled={pending || editing !== null}
                  onChange={(event) => { setSelected(event.target.value); setError(""); }}
                  className="field min-h-7 w-full min-w-0 cursor-pointer bg-transparent px-1 text-xs font-medium hover:bg-secondary"
                >
                  {conversations.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
                </select>
              </div>
            ) : <p className="text-muted-foreground">No conversations yet.</p>}
            {!editing && (
              <button type="button" className="button min-h-7 gap-1 px-1.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                disabled={pending} onClick={() => edit("create")}>
                <Icon name="plus" size={13} />
                New conversation
              </button>
            )}
          </div>
          {editing ? (
            <form onSubmit={save} className="space-y-1 py-1">
              <label className="block font-medium" htmlFor="conversation-title">Conversation title</label>
              <input
                id="conversation-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                disabled={pending}
                autoFocus
                className="field min-h-7 w-full text-xs"
              />
              <div className="flex flex-wrap gap-1.5">
                <button type="submit" className="button button-primary min-h-7 px-2 text-xs" disabled={pending || !title.trim()}>
                  {editing === "create" ? "Create conversation" : "Save title"}
                </button>
                <button type="button" className="button button-secondary min-h-7 px-2 text-xs" disabled={pending}
                  onClick={() => { setEditing(null); setError(""); }}>Cancel</button>
              </div>
            </form>
          ) : active && (
            <div className="flex flex-wrap gap-x-1">
              <button type="button" className="button min-h-6 px-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
                disabled={pending} onClick={() => edit("rename")}>Rename conversation</button>
              <button type="button" className="button min-h-6 px-1 text-xs text-muted-foreground hover:bg-destructive-surface hover:text-destructive"
                disabled={pending} onClick={remove}>Delete conversation</button>
            </div>
          )}
          {pending && <p role="status">Updating conversations…</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
      )}
      {active ? (
        <ConversationChat
          key={active.id} conversationId={active.id} documentId={documentId} onNavigate={onNavigate} model={modelSelection.model}
          selections={selections} current={current} renderMessageAction={renderMessageAction}
          contextPreview={contextPreview} modelControl={modelControl}
        />
      ) : (
        <div className="mx-4 mt-4 mb-3 space-y-2 rounded-xl border bg-card p-3 sm:mx-5 lg:mt-auto">
          {contextPreview}
          {modelControl}
        </div>
      )}
    </div>
  );
}
