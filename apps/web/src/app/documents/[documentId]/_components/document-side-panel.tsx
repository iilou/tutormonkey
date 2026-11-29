"use client";

import { type KeyboardEvent, useRef, useState } from "react";

import { Icon } from "@/components/ui/icon";
import { useAnnotations } from "@/features/annotations/api/get-annotations";
import { AnnotationsList } from "@/features/annotations/components/annotations-list";
import { SaveAnnotationButton } from "@/features/annotations/components/save-annotation-button";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import type { DocumentLocation, ReaderPassage } from "@/types/api";

const tabs = ["Chat", "Annotations"] as const;
type Tab = (typeof tabs)[number];

type DocumentSidePanelProps = {
  documentId: string;
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  onClose: () => void;
  onRemoveSelection: (passage: ReaderPassage) => void;
  onGoToLocation: (location: DocumentLocation) => void;
};

export function DocumentSidePanel({
  documentId,
  selections,
  currentPassage,
  onClose,
  onRemoveSelection,
  onGoToLocation,
}: DocumentSidePanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>("Chat");
  const chatTab = useRef<HTMLButtonElement>(null);
  const annotationsTab = useRef<HTMLButtonElement>(null);
  const annotationsQuery = useAnnotations({ documentId });
  const annotations = annotationsQuery.data ?? [];
  const savedMessageIds = new Set(annotations.map((annotation) => annotation.message_id));

  function moveBetweenTabs(event: KeyboardEvent<HTMLDivElement>) {
    let nextTab: Tab;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      nextTab = activeTab === "Chat" ? "Annotations" : "Chat";
    } else if (event.key === "Home") {
      nextTab = "Chat";
    } else if (event.key === "End") {
      nextTab = "Annotations";
    } else {
      return;
    }
    event.preventDefault();
    setActiveTab(nextTab);
    const nextButton = nextTab === "Chat" ? chatTab : annotationsTab;
    nextButton.current?.focus();
  }

  return (
    <div className="flex min-h-0 flex-col lg:h-full">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-5">
        <div
          role="tablist"
          aria-label="Document tools"
          className="flex h-full min-w-0 items-stretch gap-2"
          onKeyDown={moveBetweenTabs}
        >
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`reader-tab-${tab}`}
              aria-controls={`reader-panel-${tab}`}
              aria-selected={activeTab === tab}
              tabIndex={activeTab === tab ? 0 : -1}
              ref={tab === "Chat" ? chatTab : annotationsTab}
              onClick={() => setActiveTab(tab)}
              className="flex min-w-0 items-center gap-1.5 border-b-2 border-transparent px-1 font-serif text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 aria-selected:border-primary aria-selected:text-foreground"
            >
              <Icon name={tab === "Chat" ? "chat" : "bookmark"} size={15} />
              {tab}
              {tab === "Annotations" && annotations.length > 0 && (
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
        role="tabpanel"
        aria-labelledby="reader-tab-Chat"
        id="reader-panel-Chat"
        hidden={activeTab !== "Chat"}
        className="min-h-0 flex-1 lg:overflow-auto"
      >
        <ChatPanel
          documentId={documentId}
          selections={selections}
          currentPassage={currentPassage}
          onRemoveSelection={onRemoveSelection}
          onGoToLocation={onGoToLocation}
          renderMessageAction={(message) =>
            annotationsQuery.isSuccess && (
              <SaveAnnotationButton
                documentId={documentId}
                messageId={message.id}
                isSaved={savedMessageIds.has(message.id)}
              />
            )
          }
        />
      </div>
      <div
        role="tabpanel"
        aria-labelledby="reader-tab-Annotations"
        id="reader-panel-Annotations"
        hidden={activeTab !== "Annotations"}
        tabIndex={0}
        className="min-h-0 flex-1 p-3 text-sm sm:p-5 lg:overflow-auto"
      >
        <AnnotationsList documentId={documentId} onGoToLocation={onGoToLocation} />
      </div>
    </div>
  );
}
