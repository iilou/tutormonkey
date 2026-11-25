"use client";

import { type FormEvent, type ReactNode, useState, useTransition } from "react";

import { deleteConversationAction, saveConversationAction } from "./actions";
import { ChatContextPreview } from "./chat-context-preview";
import { ConversationChat } from "./conversation-chat";
import { ModelSelect, useModelSelection } from "./model-select";
import type { Conversation, Message } from "./types";
import type { ReaderPassage } from "@/features/reader/reader-context";
import { useApiQuery } from "@/lib/api/use-api-query";

const button = "rounded-md border bg-background px-2 py-1 disabled:opacity-60";

export function ChatPanel({ documentId, selections, current, onRemove, renderMessageAction }: {
  documentId: string;
  selections: ReaderPassage[];
  current: ReaderPassage | null;
  onRemove: (passage: ReaderPassage) => void;
  renderMessageAction: (message: Message) => ReactNode;
}) {
  const { result, update, retry } = useApiQuery<Conversation[]>(`/api/documents/${documentId}/conversations`);
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState<"create" | "rename" | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const modelSelection = useModelSelection();
  const conversations = result.status === "ready" ? result.data : [];
  const active = conversations.find((conversation) => conversation.id === selected) ?? conversations[0];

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
    <div className="space-y-4 rounded-md border bg-secondary p-3 text-sm">
      {result.status === "loading" && <p role="status">Loading conversations…</p>}
      {result.status === "error" && (
        <div role="alert">
          Couldn’t load conversations.{" "}
          <button type="button" className="underline" onClick={retry}>Retry conversations</button>
        </div>
      )}
      {result.status === "ready" && (
        <div className="space-y-3">
          {active ? (
            <div className="space-y-1">
              <label className="block font-medium" htmlFor="chat-conversation">Conversation</label>
              <select
                id="chat-conversation"
                value={active.id}
                disabled={pending || editing !== null}
                onChange={(event) => { setSelected(event.target.value); setError(""); }}
                className="w-full rounded-md border border-input bg-background px-2 py-1"
              >
                {conversations.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
              </select>
            </div>
          ) : <p>No conversations yet.</p>}
          {editing ? (
            <form onSubmit={save} className="space-y-2">
              <label className="block font-medium" htmlFor="conversation-title">Conversation title</label>
              <input
                id="conversation-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                disabled={pending}
                autoFocus
                className="w-full rounded-md border border-input bg-background px-2 py-1"
              />
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={button} disabled={pending || !title.trim()}>
                  {editing === "create" ? "Create conversation" : "Save title"}
                </button>
                <button type="button" className={button} disabled={pending}
                  onClick={() => { setEditing(null); setError(""); }}>Cancel</button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={pending} onClick={() => edit("create")}>
                New conversation
              </button>
              {active && (
                <>
                  <button type="button" className={button} disabled={pending} onClick={() => edit("rename")}>
                    Rename conversation
                  </button>
                  <button type="button" className={`${button} text-destructive`} disabled={pending} onClick={remove}>
                    Delete conversation
                  </button>
                </>
              )}
            </div>
          )}
          {pending && <p role="status">Updating conversations…</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </div>
      )}
      <ModelSelect {...modelSelection} />
      <ChatContextPreview selections={selections} current={current} onRemove={onRemove} />
      {active && (
        <ConversationChat
          key={active.id} conversationId={active.id} model={modelSelection.model}
          selections={selections} current={current} renderMessageAction={renderMessageAction}
        />
      )}
    </div>
  );
}
