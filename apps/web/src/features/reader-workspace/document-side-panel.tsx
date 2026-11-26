"use client";

import { type KeyboardEvent, useRef, useState } from "react";

import { AnnotationsPanel } from "@/features/annotations/annotations-panel";
import { SaveAnnotationButton } from "@/features/annotations/save-annotation-button";
import type { Annotation } from "@/features/annotations/types";
import { ChatPanel } from "@/features/chat/chat-panel";
import type { DocumentPassage, NavigateToSource } from "@/lib/document-location";
import { Icon } from "@/components/ui/icon";
import { useApiQuery } from "@/lib/api/use-api-query";

const tabs = ["Chat", "Annotations"] as const;
type Tab = typeof tabs[number];

export function DocumentSidePanel({ documentId, selections, current, onClose, onRemove, onNavigate }: {
  documentId: string;
  selections: DocumentPassage[];
  current: DocumentPassage | null;
  onClose: () => void;
  onRemove: (passage: DocumentPassage) => void;
  onNavigate: NavigateToSource;
}) {
  const [tab, setTab] = useState<Tab>("Chat");
  const chatTab = useRef<HTMLButtonElement>(null);
  const annotationsTab = useRef<HTMLButtonElement>(null);
  const { result, update, refresh: retry } = useApiQuery<Annotation[]>(`/api/documents/${documentId}/annotations`);
  const annotations = result.status === "ready" ? result.data : [];

  function handleArrow(event: KeyboardEvent<HTMLDivElement>) {
    let target: Tab;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        target = tab === "Chat" ? "Annotations" : "Chat";
        break;
      case "Home":
        target = "Chat";
        break;
      case "End":
        target = "Annotations";
        break;
      default:
        return;
    }
    event.preventDefault();
    setTab(target);
    (target === "Chat" ? chatTab : annotationsTab).current?.focus();
  }

  return (
    <div className="flex min-h-0 flex-col lg:h-full">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-5">
        <div role="tablist" aria-label="Document tools" className="flex h-full min-w-0 items-stretch gap-2" onKeyDown={handleArrow}>
          {tabs.map((item) => (
            <button
              key={item} type="button" role="tab" id={`reader-tab-${item}`} aria-controls={`reader-panel-${item}`}
              aria-selected={tab === item} tabIndex={tab === item ? 0 : -1}
              ref={item === "Chat" ? chatTab : annotationsTab}
              onClick={() => setTab(item)}
              className="flex min-w-0 items-center gap-1.5 border-b-2 border-transparent px-1 font-serif text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 aria-selected:border-primary aria-selected:text-foreground"
            >
              <Icon name={item === "Chat" ? "chat" : "bookmark"} size={15} />
              {item}
              {item === "Annotations" && annotations.length > 0 && (
                <span aria-hidden="true" className="rounded bg-destructive-surface px-1.5 font-sans text-xs text-destructive">
                  {annotations.length}
                </span>
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Close document tools"
          className="button size-9 shrink-0 px-0 hover:bg-accent"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div
        role="tabpanel" aria-labelledby="reader-tab-Chat" id="reader-panel-Chat" hidden={tab !== "Chat"}
        className="min-h-0 flex-1 lg:overflow-auto"
      >
        <ChatPanel
          documentId={documentId} selections={selections} current={current} onRemove={onRemove} onNavigate={onNavigate}
          renderMessageAction={(message) => result.status === "ready" && (
            <SaveAnnotationButton
              documentId={documentId} messageId={message.id}
              saved={annotations.some((annotation) => annotation.message_id === message.id)}
              onSaved={(saved) => update((items) => [saved, ...items.filter((item) => item.id !== saved.id)])}
            />
          )}
        />
      </div>
      <div
        role="tabpanel" aria-labelledby="reader-tab-Annotations" id="reader-panel-Annotations"
        hidden={tab !== "Annotations"} tabIndex={0}
        className="min-h-0 flex-1 p-3 text-sm sm:p-5 lg:overflow-auto"
      >
        {result.status === "loading" && <p role="status">Loading annotations…</p>}
        {result.status === "error" && (
          <p role="alert">
            Couldn’t load annotations.{" "}
            <button type="button" className="underline" onClick={retry}>Retry annotations</button>
          </p>
        )}
        {result.status === "ready" && (
          <AnnotationsPanel
            annotations={annotations}
            onRemove={(id) => update((items) => items.filter((item) => item.id !== id))}
            onNavigate={onNavigate}
          />
        )}
      </div>
    </div>
  );
}
