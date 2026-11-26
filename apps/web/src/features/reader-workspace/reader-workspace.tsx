"use client";

import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui/icon";
import { appendSelectedPassage } from "@/features/chat/selected-passages";
import { IndexStatus } from "@/features/library/document-index-status";
import { isIndexing, latestIndexStatus } from "@/features/library/index-status";
import type { DocumentIndexStatus, DocumentMetadata } from "@/features/library/types";
import { useIndexPolling } from "@/features/library/use-index-polling";
import { DocumentReader, type DocumentReaderHandle } from "@/features/reader/document-reader";
import type { DocumentLocation, DocumentPassage } from "@/lib/document-location";

import { DocumentSidePanel } from "./document-side-panel";
import { PanelResizeHandle } from "./panel-resize-handle";
import { ReaderHeader } from "./reader-header";

const panelId = "reader-chat";
const defaultPanelWidth = 440;
const minPanelWidth = 320;
const maxPanelWidth = 640;
const minReaderWidth = 480;

export function ReaderWorkspace({ document, source }: {
  document: DocumentMetadata;
  source: DocumentLocation | null;
}) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [preferredWidth, setPreferredWidth] = useState(defaultPanelWidth);
  const [containerWidth, setContainerWidth] = useState(0);
  const [selections, setSelections] = useState<DocumentPassage[]>([]);
  const [current, setCurrent] = useState<DocumentPassage | null>(null);
  const [indexUpdate, setIndexUpdate] = useState<DocumentIndexStatus>();
  const indexing = indexUpdate ? latestIndexStatus(document.indexing, indexUpdate) : document.indexing;
  const updateIndex = useCallback((state: DocumentIndexStatus) => {
    setIndexUpdate((previous) => latestIndexStatus(previous, state));
  }, []);
  const pollUpdates = useCallback(({ indexing }: DocumentMetadata) => {
    if (indexing) updateIndex(indexing);
  }, [updateIndex]);
  useIndexPolling(`/api/documents/${encodeURIComponent(document.id)}`, isIndexing(indexing), pollUpdates);
  const reader = useRef<DocumentReaderHandle>(null);
  const workspace = useRef<HTMLElement>(null);
  const panelToggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const maxWidth = containerWidth
    ? Math.max(minPanelWidth, Math.min(maxPanelWidth, containerWidth - minReaderWidth))
    : maxPanelWidth;
  const panelWidth = Math.min(preferredWidth, maxWidth);

  useEffect(() => {
    const element = workspace.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setContainerWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (open && window.matchMedia("(width < 64rem)").matches) {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "start" });
    }
  }, [open]);

  function closePanel() {
    setOpen(false);
    panelToggle.current?.focus();
  }

  function capture(passage: DocumentPassage) {
    const next = appendSelectedPassage(selections, passage);
    if (typeof next === "string") return next;
    setSelections(next);
  }

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <ReaderHeader title={document.title} fileType={document.file_type}>
        <button
          ref={panelToggle}
          type="button"
          aria-label={open ? "Close chat — AI Chat" : "Open chat — AI Chat"}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => { setHasOpened(true); setOpen(!open); }}
          className="button shrink-0 gap-1 bg-accent px-2 text-xs text-accent-foreground hover:border-input sm:gap-2 sm:px-3 sm:text-sm"
        >
          <Icon name="panel" />
          AI Chat
        </button>
      </ReaderHeader>
      <main
        ref={workspace}
        id="main-content"
        tabIndex={-1}
        style={{ "--reader-panel-width": `${panelWidth}px` } as CSSProperties}
        className="lg:flex lg:min-h-0 lg:flex-1"
      >
        <div className="flex h-[calc(100dvh-3.5rem)] min-h-60 min-w-0 flex-1 flex-col bg-muted lg:h-auto lg:min-h-0">
          {indexing && (
            <div className="shrink-0 border-b bg-card px-4 py-2">
              <IndexStatus documentId={document.id} state={indexing} onRetry={updateIndex} />
            </div>
          )}
          <DocumentReader ref={reader} document={document} source={source} onCapture={capture} onContextChange={setCurrent} />
        </div>
        <aside
          ref={panel}
          id={panelId}
          aria-label="Document chat"
          hidden={!open}
          tabIndex={-1}
          className="min-w-0 scroll-mt-14 border-t bg-background lg:relative lg:w-(--reader-panel-width) lg:shrink-0 lg:border-s lg:border-t-0"
        >
          <PanelResizeHandle
            controls={panelId}
            width={panelWidth}
            min={minPanelWidth}
            max={maxWidth}
            onResize={(width) => setPreferredWidth(Math.min(maxWidth, Math.max(minPanelWidth, Math.round(width))))}
          />
          {hasOpened && (
            <DocumentSidePanel
              documentId={document.id}
              selections={selections}
              current={current}
              onClose={closePanel}
              onRemove={(passage) => setSelections((list) => list.filter((item) => item !== passage))}
              onNavigate={(source, crossDocument) => {
                if (crossDocument) reader.current?.rememberPosition();
                else reader.current?.navigateToSource(source);
              }}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
