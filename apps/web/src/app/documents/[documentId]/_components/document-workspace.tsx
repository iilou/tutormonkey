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
import { CHAT_ASIDE_STYLES } from "./panel-styles";
import { PanelToggle } from "./panel-toggle";
import { ReaderHeader } from "./reader-header";
import { SHELF_ID, ShelfAside } from "./shelf-aside";
import { ShelfPanel } from "./shelf-panel";
import { useCourseNavigation } from "./use-course-navigation";
import { useFocusReader } from "./use-focus-reader";
import { useReaderHotkeys } from "./use-reader-hotkeys";
import { useShelfPanel } from "./use-shelf-panel";
import { readStoredChatOpen, useSidePanel } from "./use-side-panel";

const PANEL_ID = "reader-chat";

type DocumentWorkspaceProps = {
  document: DocumentMetadata;
  initialLocation: DocumentLocation | null;
  initialConversationId: string | null;
  initialChatCourseId: string | null;
};

export function DocumentWorkspace({
  document,
  initialLocation,
  initialConversationId,
  initialChatCourseId,
}: DocumentWorkspaceProps) {
  const { panelRef: shelfPanelRef, toggleRef: shelfToggleRef, ...shelf } = useShelfPanel();
  let reservedWidth = 0;
  if (shelf.isOpen) {
    reservedWidth = shelf.width;
  }
  const isChatRequested = initialConversationId !== null || initialChatCourseId !== null;
  const { containerRef, panelRef: chatPanelRef, toggleRef: chatToggleRef, ...chat } = useSidePanel({
    startsOpen: isChatRequested || readStoredChatOpen(),
    startsClosedOnSmallScreen: initialLocation !== null,
    reservedWidth,
  });
  const [selections, setSelections] = useState<ReaderPassage[]>([]);
  const [currentPassage, setCurrentPassage] = useState<ReaderPassage | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageDocumentId, setPageDocumentId] = useState(document.id);
  if (pageDocumentId !== document.id) {
    setPageDocumentId(document.id);
    setCurrentPage(1);
  }
  const [questionFocusRequest, setQuestionFocusRequest] = useState(0);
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
  const { goToNeighbour } = useCourseNavigation(document.id);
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
    setQuestionFocusRequest((request) => request + 1);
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
        status={<IndexStatus document={document} />}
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
          label="Chat"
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
        <ShelfAside panelRef={shelfPanelRef} shelf={shelf}>
          <ShelfPanel
            documentId={document.id}
            fileType={document.file_type}
            currentPage={currentPage}
            onGoToPage={(page) => reader.current?.goToLocation({ kind: "pdf", page })}
            onClose={shelf.close}
          />
        </ShelfAside>
        <div ref={readerColumn} className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
          <DocumentReader
            ref={reader}
            document={document}
            initialLocation={initialLocation}
            onCapture={captureSelection}
            onContextChange={setCurrentPassage}
            onPageChange={setCurrentPage}
          />
        </div>
        <aside
          ref={chatPanelRef}
          id={PANEL_ID}
          aria-label="Document chat"
          hidden={!isChatShown}
          tabIndex={-1}
          onKeyDown={chat.closeOnEscape}
          className={CHAT_ASIDE_STYLES}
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
              initialChatCourseId={initialChatCourseId}
              reader={{ selections, currentPassage, fileType: document.file_type, onRemoveSelection: removeSelection }}
              questionFocusRequest={questionFocusRequest}
              onClose={chat.close}
              onGoToLocation={(location) => reader.current?.goToLocation(location)}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
