"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";

import { DocumentSidePanel } from "./document-side-panel";
import { PanelResizeHandle } from "./panel-resize-handle";
import { ReaderHeader } from "./reader-header";
import type { DocumentMetadata } from "@/features/library/types";
import { DocumentReader } from "@/features/reader/document-reader";
import { ReaderIcon } from "@/features/reader/reader-icon";
import {
  type ReaderLocation, type ReaderPassage, SELECTION_COUNT_LIMIT, SELECTION_LENGTH_LIMIT,
} from "@/features/reader/reader-context";

const panelId = "reader-chat";
const defaultPanelWidth = 440;
const minPanelWidth = 320;
const maxPanelWidth = 640;
const minReaderWidth = 480;

function samePassage(a: ReaderPassage, b: ReaderPassage) {
  return a.text === b.text && (a.kind === "pdf" && b.kind === "pdf"
    ? a.page === b.page
    : a.kind === "text" && b.kind === "text" && a.start === b.start && a.end === b.end);
}

export function ReaderWorkspace({ document }: { document: DocumentMetadata }) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [preferredWidth, setPreferredWidth] = useState(defaultPanelWidth);
  const [containerWidth, setContainerWidth] = useState(0);
  const [selections, setSelections] = useState<ReaderPassage[]>([]);
  const [current, setCurrent] = useState<ReaderPassage | null>(null);
  const [sourceJump, setSourceJump] = useState<ReaderLocation | null>(null);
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

  function capture(passage: ReaderPassage) {
    if (selections.some((item) => samePassage(item, passage))) {
      return "This selection is already in the chat context.";
    }
    const length = selections.reduce((total, item) => total + item.text.length, passage.text.length);
    if (selections.length >= SELECTION_COUNT_LIMIT || length > SELECTION_LENGTH_LIMIT) {
      return "The chat selection limit is reached. Remove a selection or select a shorter passage.";
    }
    setSelections([...selections, passage]);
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
          <ReaderIcon name="panel" />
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
          <DocumentReader
            document={document} onCapture={capture} onContextChange={setCurrent} sourceJump={sourceJump}
          />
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
              onNavigate={(source) => setSourceJump({ ...source })}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
