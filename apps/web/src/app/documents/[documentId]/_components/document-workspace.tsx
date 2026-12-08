"use client";

import { PanelRight } from "lucide-react";
import { type CSSProperties, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { appendSelectedPassage } from "@/features/chat/utils/selected-passages";
import { IndexStatus } from "@/features/library/components/index-status";
import { DocumentReader, type DocumentReaderHandle } from "@/features/reader/components/document-reader";
import type { DocumentLocation, DocumentMetadata, ReaderPassage } from "@/types/api";

import { DocumentSidePanel } from "./document-side-panel";
import { PanelResizeHandle } from "./panel-resize-handle";
import { ReaderHeader } from "./reader-header";
import { useSidePanel } from "./use-side-panel";

const PANEL_ID = "reader-chat";

type DocumentWorkspaceProps = {
  document: DocumentMetadata;
  initialLocation: DocumentLocation | null;
  initialConversationId: string | null;
};

export function DocumentWorkspace({ document, initialLocation, initialConversationId }: DocumentWorkspaceProps) {
  const {
    isOpen,
    hasOpened,
    width,
    minWidth,
    maxWidth,
    containerRef,
    panelRef,
    toggleRef,
    toggle,
    close,
    closeOnEscape,
    resize,
  } = useSidePanel({
    startsOpen: initialConversationId !== null,
    startsClosedOnSmallScreen: initialLocation !== null,
  });
  const [selections, setSelections] = useState<ReaderPassage[]>([]);
  const [currentPassage, setCurrentPassage] = useState<ReaderPassage | null>(null);
  const reader = useRef<DocumentReaderHandle>(null);

  let toggleLabel = "Open chat — AI Chat";
  let toggleVariant: "primary" | "secondary" = "secondary";
  if (isOpen) {
    toggleLabel = "Close chat — AI Chat";
    toggleVariant = "primary";
  }

  function captureSelection(passage: ReaderPassage) {
    const result = appendSelectedPassage(selections, passage);
    if (typeof result === "string") {
      return result;
    }
    setSelections(result);
  }

  function removeSelection(passage: ReaderPassage) {
    setSelections((list) => list.filter((item) => item !== passage));
  }

  return (
    <div className="flex h-dvh flex-col overflow-clip">
      <ReaderHeader
        title={document.display_name}
        fileType={document.file_type}
        status={<IndexStatus document={document} layout="inline" />}
      >
        <Button
          ref={toggleRef}
          variant={toggleVariant}
          size="sm"
          aria-label={toggleLabel}
          aria-expanded={isOpen}
          aria-controls={PANEL_ID}
          onClick={toggle}
        >
          <PanelRight />
          AI Chat
        </Button>
      </ReaderHeader>
      <main
        ref={containerRef}
        id="main-content"
        tabIndex={-1}
        style={{ "--reader-panel-width": `${width}px` } as CSSProperties}
        className="relative flex min-h-0 flex-1"
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
          <DocumentReader
            ref={reader}
            document={document}
            initialLocation={initialLocation}
            onCapture={captureSelection}
            onContextChange={setCurrentPassage}
          />
        </div>
        <aside
          ref={panelRef}
          id={PANEL_ID}
          aria-label="Document chat"
          hidden={!isOpen}
          tabIndex={-1}
          onKeyDown={closeOnEscape}
          className="absolute inset-0 z-10 min-w-0 bg-canvas lg:relative lg:inset-auto lg:w-(--reader-panel-width) lg:shrink-0 lg:border-s"
        >
          <PanelResizeHandle
            controls={PANEL_ID}
            width={width}
            min={minWidth}
            max={maxWidth}
            onResize={resize}
          />
          {hasOpened && (
            <DocumentSidePanel
              documentId={document.id}
              initialConversationId={initialConversationId}
              selections={selections}
              currentPassage={currentPassage}
              onClose={close}
              onRemoveSelection={removeSelection}
              onGoToLocation={(location) => reader.current?.goToLocation(location)}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
