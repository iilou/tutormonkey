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
import { useCourseNavigation } from "./use-course-navigation";
import { useFocusReader } from "./use-focus-reader";
import { useReaderHotkeys } from "./use-reader-hotkeys";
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
  const { panelRef: shelfPanelRef, toggleRef: shelfToggleRef, ...shelf } = useShelfPanel();
  let reservedWidth = 0;
  if (shelf.isOpen) {
    reservedWidth = shelf.width;
  }
  const { containerRef, panelRef: chatPanelRef, toggleRef: chatToggleRef, ...chat } = useSidePanel({
    startsOpen: initialConversationId !== null,
    startsClosedOnSmallScreen: initialLocation !== null,
    reservedWidth,
  });
  const [selections, setSelections] = useState<ReaderPassage[]>([]);
  const [currentPassage, setCurrentPassage] = useState<ReaderPassage | null>(null);
  const [isQuestionFocusPending, setIsQuestionFocusPending] = useState(false);
  const reader = useRef<DocumentReaderHandle>(null);
  const readerColumn = useRef<HTMLDivElement>(null);
  const isSmallViewport = useIsSmallScreen();
  const isChatCovered = isSmallViewport && shelf.isOpen;
  const isChatShown = chat.isOpen && !isChatCovered;
  let focusOnLoadKey: string | null = document.id;
  if (initialConversationId !== null) {
    focusOnLoadKey = null;
  }
  const focusReader = useFocusReader(readerColumn, focusOnLoadKey);
  const { goToNeighbour } = useCourseNavigation({
    documentId: document.id,
    currentCourseId: document.current_course_id,
  });
  useReaderHotkeys(readerColumn, { toggleShelf, openChat, refocus, goToNeighbour });

  function toggleShelf() {
    const isOpeningOnSmallScreen = !shelf.isOpen && isSmallScreen();
    if (isOpeningOnSmallScreen) {
      chat.hide();
    }
    shelf.toggle();
  }

  function toggleChat() {
    const isOpening = !isChatShown;
    if (isOpening && isSmallScreen()) {
      shelf.hide();
    }
    const isAlreadyOpenUnderShelf = isOpening && chat.isOpen;
    if (isAlreadyOpenUnderShelf) {
      return;
    }
    chat.toggle();
  }

  function openChat() {
    if (!isChatShown) {
      toggleChat();
    }
    setIsQuestionFocusPending(true);
  }

  function refocus() {
    if (isSmallScreen()) {
      shelf.hide();
      chat.hide();
    }
    focusReader();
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
    "--reader-panel-width": `${chat.width}px`,
    "--reader-shelf-width": `${shelf.width}px`,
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
          isOpen={shelf.isOpen}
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
          hidden={!shelf.isOpen}
          tabIndex={-1}
          onKeyDown={shelf.closeOnEscape}
          className="absolute inset-0 z-20 min-w-0 bg-canvas lg:relative lg:inset-auto lg:w-(--reader-shelf-width) lg:shrink-0 lg:border-e"
        >
          <PanelResizeHandle
            controls={SHELF_ID}
            label="Resize shelf"
            edge="right"
            width={shelf.width}
            min={shelf.minWidth}
            max={shelf.maxWidth}
            onResize={shelf.resize}
          />
          {shelf.isOpen && <ShelfPanel documentId={document.id} onClose={shelf.close} />}
        </aside>
        <div ref={readerColumn} className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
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
          onKeyDown={chat.closeOnEscape}
          className="absolute inset-0 z-10 min-w-0 bg-canvas lg:relative lg:inset-auto lg:w-(--reader-panel-width) lg:shrink-0 lg:border-s"
        >
          <PanelResizeHandle
            controls={PANEL_ID}
            label="Resize document tools"
            width={chat.width}
            min={chat.minWidth}
            max={chat.maxWidth}
            onResize={chat.resize}
          />
          {chat.hasOpened && (
            <DocumentSidePanel
              documentId={document.id}
              initialConversationId={initialConversationId}
              selections={selections}
              currentPassage={currentPassage}
              focusQuestion={isQuestionFocusPending}
              onQuestionFocused={() => setIsQuestionFocusPending(false)}
              onClose={chat.close}
              onRemoveSelection={removeSelection}
              onGoToLocation={(location) => reader.current?.goToLocation(location)}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
