"use client";

import { Library, PanelRight } from "lucide-react";
import { type CSSProperties, useRef, useState } from "react";

import { appendSelectedPassage } from "@/features/chat/utils/selected-passages";
import { IndexStatus } from "@/features/library/components/index-status";
import { DocumentReader, type DocumentReaderHandle } from "@/features/reader/components/document-reader";
import type { DocumentLocation, DocumentMetadata, ReaderPassage } from "@/types/api";

import { DocumentSidePanel } from "./document-side-panel";
import { isSmallScreen, useIsSmallScreen } from "./is-small-screen";
import { PanelResizeHandle } from "./panel-resize-handle";
import { PanelToggle } from "./panel-toggle";
import { ReaderHeader } from "./reader-header";
import { ShelfPanel } from "./shelf-panel";
import { useShelfPanel } from "./use-shelf-panel";
import { useSidePanel } from "./use-side-panel";

const PANEL_ID = "reader-chat";
const SHELF_ID = "reader-shelf";

type DocumentWorkspaceProps = {
  document: DocumentMetadata;
  initialLocation: DocumentLocation | null;
  initialConversationId: string | null;
};

export function DocumentWorkspace({ document, initialLocation, initialConversationId }: DocumentWorkspaceProps) {
  const {
    isOpen: isShelfOpen,
    width: shelfWidth,
    minWidth: shelfMinWidth,
    maxWidth: shelfMaxWidth,
    panelRef: shelfPanelRef,
    toggleRef: shelfToggleRef,
    toggle: toggleShelfPanel,
    hide: hideShelf,
    close: closeShelf,
    closeOnEscape: closeShelfOnEscape,
    resize: resizeShelf,
  } = useShelfPanel();
  let reservedWidth = 0;
  if (isShelfOpen) {
    reservedWidth = shelfWidth;
  }
  const {
    isOpen: isChatOpen,
    hasOpened: hasChatOpened,
    width: chatWidth,
    minWidth: chatMinWidth,
    maxWidth: chatMaxWidth,
    containerRef,
    panelRef: chatPanelRef,
    toggleRef: chatToggleRef,
    toggle: toggleChatPanel,
    hide: hideChat,
    close: closeChat,
    closeOnEscape: closeChatOnEscape,
    resize: resizeChat,
  } = useSidePanel({
    startsOpen: initialConversationId !== null,
    startsClosedOnSmallScreen: initialLocation !== null,
    reservedWidth,
  });
  const [selections, setSelections] = useState<ReaderPassage[]>([]);
  const [currentPassage, setCurrentPassage] = useState<ReaderPassage | null>(null);
  const reader = useRef<DocumentReaderHandle>(null);
  const isSmallViewport = useIsSmallScreen();
  const isChatCovered = isSmallViewport && isShelfOpen;
  const isChatShown = isChatOpen && !isChatCovered;

  function toggleShelf() {
    const isOpeningOnSmallScreen = !isShelfOpen && isSmallScreen();
    if (isOpeningOnSmallScreen) {
      hideChat();
    }
    toggleShelfPanel();
  }

  function toggleChat() {
    const isOpening = !isChatShown;
    if (isOpening && isSmallScreen()) {
      hideShelf();
    }
    const isAlreadyOpenUnderShelf = isOpening && isChatOpen;
    if (isAlreadyOpenUnderShelf) {
      return;
    }
    toggleChatPanel();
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

  const panelWidths = {
    "--reader-panel-width": `${chatWidth}px`,
    "--reader-shelf-width": `${shelfWidth}px`,
  } as CSSProperties;

  return (
    <div className="flex h-dvh flex-col overflow-clip">
      <ReaderHeader
        title={document.display_name}
        fileType={document.file_type}
        status={<IndexStatus document={document} layout="inline" />}
      >
        <PanelToggle
          ref={shelfToggleRef}
          label="Shelf"
          panelName="shelf"
          icon={<Library />}
          isOpen={isShelfOpen}
          controls={SHELF_ID}
          onClick={toggleShelf}
        />
        <PanelToggle
          ref={chatToggleRef}
          label="AI Chat"
          panelName="chat"
          icon={<PanelRight />}
          isOpen={isChatShown}
          controls={PANEL_ID}
          onClick={toggleChat}
        />
      </ReaderHeader>
      <main
        ref={containerRef}
        id="main-content"
        tabIndex={-1}
        style={panelWidths}
        className="relative flex min-h-0 flex-1"
      >
        <aside
          ref={shelfPanelRef}
          id={SHELF_ID}
          aria-label="Shelf"
          hidden={!isShelfOpen}
          tabIndex={-1}
          onKeyDown={closeShelfOnEscape}
          className="absolute inset-0 z-20 min-w-0 bg-canvas lg:relative lg:inset-auto lg:w-(--reader-shelf-width) lg:shrink-0 lg:border-e"
        >
          <PanelResizeHandle
            controls={SHELF_ID}
            label="Resize shelf"
            edge="right"
            width={shelfWidth}
            min={shelfMinWidth}
            max={shelfMaxWidth}
            onResize={resizeShelf}
          />
          {isShelfOpen && <ShelfPanel documentId={document.id} onClose={closeShelf} />}
        </aside>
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
          ref={chatPanelRef}
          id={PANEL_ID}
          aria-label="Document chat"
          hidden={!isChatShown}
          tabIndex={-1}
          onKeyDown={closeChatOnEscape}
          className="absolute inset-0 z-10 min-w-0 bg-canvas lg:relative lg:inset-auto lg:w-(--reader-panel-width) lg:shrink-0 lg:border-s"
        >
          <PanelResizeHandle
            controls={PANEL_ID}
            label="Resize document tools"
            width={chatWidth}
            min={chatMinWidth}
            max={chatMaxWidth}
            onResize={resizeChat}
          />
          {hasChatOpened && (
            <DocumentSidePanel
              documentId={document.id}
              initialConversationId={initialConversationId}
              selections={selections}
              currentPassage={currentPassage}
              onClose={closeChat}
              onRemoveSelection={removeSelection}
              onGoToLocation={(location) => reader.current?.goToLocation(location)}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
