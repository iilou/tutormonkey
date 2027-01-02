"use client";

import { Library, PanelRight } from "lucide-react";
import dynamic from "next/dynamic";
import { type MouseEvent, useRef, useState } from "react";

import { IndexStatus } from "@/features/library/components/index-status";
import { DocumentReader, type DocumentReaderHandle } from "@/features/reader/components/document-reader";
import { DownloadDocumentButton } from "@/features/reader/components/download-document-button";
import { ReadingFrame } from "@/features/reader/components/reading-frame";
import type { DocumentLocation, DocumentMetadata } from "@/types/api";

import { DocumentNotesPanel } from "./document-notes-panel";
import { NotesOverReader } from "./notes-over-reader";
import { findClickedLink, readPageInDocument } from "./page-link";
import { PanelResizeHandle } from "./panel-resize-handle";
import { CHAT_ASIDE_STYLES } from "./panel-styles";
import { PanelToggle } from "./panel-toggle";
import { ReaderHeader } from "./reader-header";
import { AtReaderPosition, useTrackReaderPosition } from "./reader-position";
import { SHELF_ID, ShelfAside } from "./shelf-aside";
import { ShelfPanel } from "./shelf-panel";
import { useCourseNavigation } from "./use-course-navigation";
import { LeaveModal } from "./leave-modal";
import { useDocumentNotes } from "./use-document-notes";
import { useFocusReader } from "./use-focus-reader";
import { useLeaveGuard } from "./use-leave-guard";
import { importSidePanel } from "./use-prefetch-workspace";
import { useReaderHotkeys } from "./use-reader-hotkeys";
import { useReaderPanels } from "./use-reader-panels";
import { useRefreshMessages } from "./use-refresh-messages";
import { useSelectedPassages } from "./use-selected-passages";

const PANEL_ID = "reader-chat";

const DocumentSidePanel = dynamic(() => importSidePanel().then((module) => module.DocumentSidePanel), { ssr: false });

type DocumentWorkspaceProps = {
  document: DocumentMetadata;
  initialLocation: DocumentLocation | null;
  initialConversationId: string | null;
  opensChat: boolean;
};

export function DocumentWorkspace({
  document,
  initialLocation,
  initialConversationId,
  opensChat,
}: DocumentWorkspaceProps) {
  const { containerRef, shelfPanelRef, shelfToggleRef, chatPanelRef, chatToggleRef, ...panels } = useReaderPanels({
    opensChat: opensChat || initialConversationId !== null,
    startsClosedOnSmallScreen: initialLocation !== null,
  });
  const { shelf, chat, isChatShown } = panels;
  const passages = useSelectedPassages();
  const { setPage, setPassage } = useTrackReaderPosition();
  const [questionFocusRequest, setQuestionFocusRequest] = useState(0);
  const reader = useRef<DocumentReaderHandle>(null);
  const readerColumn = useRef<HTMLDivElement>(null);
  let focusOnLoadKey: string | null = document.id;
  if (initialConversationId !== null) {
    focusOnLoadKey = null;
  }
  const focusReader = useFocusReader(readerColumn, focusOnLoadKey);
  const course = useCourseNavigation(document.id);
  const documentNotes = useDocumentNotes({
    document,
    openNotesPanel: () => panels.openTool("Notes"),
    closeCoveringPanels: panels.closeCoveringPanels,
    onOpenLocation: showLocation,
  });
  const refreshMessages = useRefreshMessages();
  const leaveGuard = useLeaveGuard(documentNotes.workspace.editor.hasUnsaved);
  useReaderHotkeys(readerColumn, { toggleShelf: panels.toggleShelf, openChat, refocus, goToNeighbour });

  function showLocation(location: DocumentLocation) {
    panels.uncoverReader();
    reader.current?.goToLocation(location);
  }

  function followCitation(event: MouseEvent<HTMLElement>) {
    const link = findClickedLink(event);
    const location = link && readPageInDocument(link, document.id);
    if (location) {
      event.preventDefault();
      documentNotes.uncoverReader();
      showLocation(location);
    }
  }

  function goToNeighbour(step: -1 | 1) {
    leaveGuard.leaveOrAsk(() => course.goToNeighbour(step));
  }

  function openChat() {
    panels.openTool("Chat");
    setQuestionFocusRequest((request) => request + 1);
  }

  function refocus() {
    panels.uncoverReader();
    focusReader();
  }

  function leave() {
    documentNotes.uncoverReader();
    leaveGuard.leave();
  }

  const isNotesInPanel = documentNotes.view === "panel";
  const notes = (
    <AtReaderPosition>
      {({ page, pageCount }) => (
        <DocumentNotesPanel
          document={document}
          currentPage={page}
          pageCount={pageCount}
          notes={documentNotes}
          onDeleted={refreshMessages}
        />
      )}
    </AtReaderPosition>
  );

  const header = (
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
        onClick={panels.toggleShelf}
      />
      <PanelToggle
        ref={chatToggleRef}
        label="Chat"
        panelName="chat"
        icon={<PanelRight />}
        isOpen={isChatShown}
        controls={PANEL_ID}
        onClick={panels.toggleChat}
      />
      <DownloadDocumentButton document={document} compact />
    </ReaderHeader>
  );

  return (
    <ReadingFrame header={header}>
      <main
        ref={containerRef}
        id="main-content"
        tabIndex={-1}
        style={panels.widths}
        className="relative flex min-h-0 flex-1"
      >
        <ShelfAside panelRef={shelfPanelRef} shelf={shelf}>
          <AtReaderPosition>
            {({ page: currentPage }) => (
              <ShelfPanel
                documentId={document.id}
                fileType={document.file_type}
                currentPage={currentPage}
                onGoToPage={(page) => reader.current?.goToLocation({ kind: "pdf", page })}
                onClose={shelf.close}
              />
            )}
          </AtReaderPosition>
        </ShelfAside>
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <div ref={readerColumn} inert={documentNotes.view === "full"} className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
            <DocumentReader
              ref={reader}
              document={document}
              initialLocation={initialLocation}
              onCapture={passages.capture}
              onContextChange={setPassage}
              onPageChange={setPage}
            />
          </div>
          {!isNotesInPanel && <NotesOverReader notes={documentNotes}>{notes}</NotesOverReader>}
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
            <AtReaderPosition>
              {({ page, passage }) => (
                <DocumentSidePanel
                  documentId={document.id}
                  courseId={document.course_id}
                  initialConversationId={initialConversationId}
                  reader={{
                    selections: passages.selections,
                    currentPassage: passage,
                    page,
                    fileType: document.file_type,
                    onRemoveSelection: passages.remove,
                  }}
                  questionFocusRequest={questionFocusRequest}
                  activeTool={isNotesInPanel ? panels.activeTool : "Chat"}
                  onToolChange={panels.changeTool}
                  notes={isNotesInPanel ? notes : null}
                  onShowNote={documentNotes.showNote}
                  onChatClick={followCitation}
                  onClose={chat.close}
                />
              )}
            </AtReaderPosition>
          )}
        </aside>
      </main>
      <LeaveModal isOpen={leaveGuard.isAsking} onStay={leaveGuard.stay} onLeave={leave} />
    </ReadingFrame>
  );
}
