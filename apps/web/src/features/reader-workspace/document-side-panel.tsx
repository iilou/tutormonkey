"use client";

import { type KeyboardEvent, useRef, useState } from "react";

import { AnnotationsPanel } from "@/features/annotations/annotations-panel";
import { SaveAnnotationButton } from "@/features/annotations/save-annotation-button";
import type { Annotation } from "@/features/annotations/types";
import { ChatPanel } from "@/features/chat/chat-panel";
import type { ReaderLocation, ReaderPassage } from "@/features/reader/reader-context";
import { useApiQuery } from "@/lib/api/use-api-query";

const tabs = ["Chat", "Annotations"] as const;
type Tab = typeof tabs[number];

export function DocumentSidePanel({ documentId, selections, current, onRemove, onNavigate }: {
  documentId: string;
  selections: ReaderPassage[];
  current: ReaderPassage | null;
  onRemove: (passage: ReaderPassage) => void;
  onNavigate: (source: ReaderLocation) => void;
}) {
  const [tab, setTab] = useState<Tab>("Chat");
  const chatTab = useRef<HTMLButtonElement>(null);
  const annotationsTab = useRef<HTMLButtonElement>(null);
  const { result, update, retry } = useApiQuery<Annotation[]>(`/api/documents/${documentId}/annotations`);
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
    <div className="space-y-2">
      <div role="tablist" aria-label="Document tools" className="flex gap-2" onKeyDown={handleArrow}>
        {tabs.map((item) => (
          <button
            key={item} type="button" role="tab" id={`reader-tab-${item}`} aria-controls={`reader-panel-${item}`}
            aria-selected={tab === item} tabIndex={tab === item ? 0 : -1}
            ref={item === "Chat" ? chatTab : annotationsTab}
            onClick={() => setTab(item)}
            className="rounded-md border px-3 py-1 text-sm aria-selected:bg-accent"
          >
            {item}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-labelledby="reader-tab-Chat" id="reader-panel-Chat" hidden={tab !== "Chat"}>
        <ChatPanel
          documentId={documentId} selections={selections} current={current} onRemove={onRemove}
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
        className="rounded-md border bg-secondary p-3 text-sm"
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
