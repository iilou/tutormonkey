"use client";

import { PanelRight } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { appendSelectedPassage } from "@/features/chat/utils/selected-passages";
import { useDocument } from "@/features/library/api/get-document";
import { IndexStatus } from "@/features/library/components/index-status";
import { DocumentReader, type DocumentReaderHandle } from "@/features/reader/components/document-reader";
import { ApiError } from "@/lib/api-client";
import type { DocumentLocation, DocumentMetadata, ReaderPassage } from "@/types/api";

import { DocumentSidePanel } from "./document-side-panel";
import { PanelResizeHandle } from "./panel-resize-handle";
import { ReaderHeader } from "./reader-header";

const PANEL_ID = "reader-chat";
const DEFAULT_PANEL_WIDTH = 440;
const MIN_PANEL_WIDTH = 320;
const MAX_PANEL_WIDTH = 640;
const MIN_READER_WIDTH = 480;

type ReaderWorkspaceProps = {
  documentId: string;
  initialLocation: DocumentLocation | null;
  initialConversationId?: string | null;
};

export function ReaderWorkspace({ documentId, initialLocation, initialConversationId = null }: ReaderWorkspaceProps) {
  const documentQuery = useDocument({ documentId });

  if (documentQuery.isPending) {
    return (
      <>
        <ReaderHeader title="Document" />
        <main id="main-content" tabIndex={-1} className="px-4 py-6 text-sm text-fg-muted">
          <p role="status">Loading document…</p>
        </main>
      </>
    );
  }

  const document = documentQuery.data;
  if (!document || document.upload_status !== "available") {
    return (
      <>
        <ReaderHeader title={document?.display_name ?? "Document"} fileType={document?.file_type} />
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-xl px-4 py-6">
          <Alert variant="destructive">
            <AlertDescription>{unavailableMessage(document, documentQuery.error)}</AlertDescription>
          </Alert>
        </main>
      </>
    );
  }

  return (
    <AvailableDocumentWorkspace
      document={document}
      initialLocation={initialLocation}
      initialConversationId={initialConversationId}
    />
  );
}

function AvailableDocumentWorkspace({
  document,
  initialLocation,
  initialConversationId,
}: {
  document: DocumentMetadata;
  initialLocation: DocumentLocation | null;
  initialConversationId: string | null;
}) {
  const opensWithChat = initialConversationId !== null;
  const [isPanelOpen, setIsPanelOpen] = useState(opensWithChat);
  const [hasOpenedPanel, setHasOpenedPanel] = useState(opensWithChat);
  const [preferredWidth, setPreferredWidth] = useState(DEFAULT_PANEL_WIDTH);
  const [containerWidth, setContainerWidth] = useState(0);
  const [selections, setSelections] = useState<ReaderPassage[]>([]);
  const [currentPassage, setCurrentPassage] = useState<ReaderPassage | null>(null);
  const reader = useRef<DocumentReaderHandle>(null);
  const workspace = useRef<HTMLElement>(null);
  const panelToggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  let maxWidth = MAX_PANEL_WIDTH;
  if (containerWidth) {
    maxWidth = Math.max(MIN_PANEL_WIDTH, Math.min(MAX_PANEL_WIDTH, containerWidth - MIN_READER_WIDTH));
  }
  const panelWidth = Math.min(preferredWidth, maxWidth);

  useEffect(() => {
    const element = workspace.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => setContainerWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const isSmallScreen = window.matchMedia("(width < 64rem)").matches;
    if (isPanelOpen && isSmallScreen) {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "start" });
    }
  }, [isPanelOpen]);

  let panelToggleLabel = "Open chat — AI Chat";
  let panelToggleVariant: "primary" | "secondary" = "secondary";
  if (isPanelOpen) {
    panelToggleLabel = "Close chat — AI Chat";
    panelToggleVariant = "primary";
  }

  function togglePanel() {
    setHasOpenedPanel(true);
    setIsPanelOpen(!isPanelOpen);
  }

  function closePanel() {
    setIsPanelOpen(false);
    panelToggle.current?.focus();
  }

  function captureSelection(passage: ReaderPassage) {
    const result = appendSelectedPassage(selections, passage);
    if (typeof result === "string") {
      return result;
    }
    setSelections(result);
  }

  function resizePanel(width: number) {
    const clampedWidth = Math.min(maxWidth, Math.max(MIN_PANEL_WIDTH, Math.round(width)));
    setPreferredWidth(clampedWidth);
  }

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-clip">
      <ReaderHeader
        title={document.display_name}
        fileType={document.file_type}
        status={<IndexStatus document={document} layout="inline" />}
      >
        <Button
          ref={panelToggle}
          variant={panelToggleVariant}
          size="sm"
          aria-label={panelToggleLabel}
          aria-expanded={isPanelOpen}
          aria-controls={PANEL_ID}
          onClick={togglePanel}
        >
          <PanelRight />
          AI Chat
        </Button>
      </ReaderHeader>
      <main
        ref={workspace}
        id="main-content"
        tabIndex={-1}
        style={{ "--reader-panel-width": `${panelWidth}px` } as CSSProperties}
        className="lg:flex lg:min-h-0 lg:flex-1"
      >
        <div className="flex h-[calc(100dvh-3.5rem)] min-h-60 min-w-0 flex-1 flex-col bg-canvas lg:h-auto lg:min-h-0">
          <DocumentReader
            ref={reader}
            document={document}
            initialLocation={initialLocation}
            onCapture={captureSelection}
            onContextChange={setCurrentPassage}
          />
        </div>
        <aside
          ref={panel}
          id={PANEL_ID}
          aria-label="Document chat"
          hidden={!isPanelOpen}
          tabIndex={-1}
          className="min-w-0 scroll-mt-14 border-t border-line bg-canvas lg:relative lg:w-(--reader-panel-width) lg:shrink-0 lg:border-s lg:border-t-0"
        >
          <PanelResizeHandle
            controls={PANEL_ID}
            width={panelWidth}
            min={MIN_PANEL_WIDTH}
            max={maxWidth}
            onResize={resizePanel}
          />
          {hasOpenedPanel && (
            <DocumentSidePanel
              documentId={document.id}
              initialConversationId={initialConversationId}
              selections={selections}
              currentPassage={currentPassage}
              onClose={closePanel}
              onRemoveSelection={(passage) => setSelections((list) => list.filter((item) => item !== passage))}
              onGoToLocation={(location) => reader.current?.goToLocation(location)}
            />
          )}
        </aside>
      </main>
    </div>
  );
}

function unavailableMessage(document: DocumentMetadata | undefined, error: Error | null) {
  if (error instanceof ApiError && error.status === 404) {
    return "Document not found.";
  }
  if (error) {
    return "Couldn’t load this document. Refresh to try again.";
  }
  if (document && document.upload_status !== "available") {
    return "This document isn’t available to read yet.";
  }
  return "Document not found.";
}
