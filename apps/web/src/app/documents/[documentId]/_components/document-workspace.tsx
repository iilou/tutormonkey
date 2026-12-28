"use client";

import { Library, PanelRight } from "lucide-react";
import { useRef, useState } from "react";

import { IndexStatus } from "@/features/library/components/index-status";
import { NotesPanel } from "@/features/notes/components/notes-panel";
import { useNotesEditor } from "@/features/notes/hooks/use-notes-editor";
import { DocumentReader, type DocumentReaderHandle } from "@/features/reader/components/document-reader";
import type { DocumentLocation, DocumentMetadata, ReaderPassage } from "@/types/api";

import { DocumentSidePanel } from "./document-side-panel";
import { PanelResizeHandle } from "./panel-resize-handle";
import { CHAT_ASIDE_STYLES } from "./panel-styles";
import { PanelToggle } from "./panel-toggle";
import { ReaderHeader } from "./reader-header";
import { SHELF_ID, ShelfAside } from "./shelf-aside";
import { ShelfPanel } from "./shelf-panel";
import { useCourseNavigation } from "./use-course-navigation";
import { LeaveModal } from "./leave-modal";
import { useCurrentPage } from "./use-current-page";
import { useFocusReader } from "./use-focus-reader";
import { useLeaveGuard } from "./use-leave-guard";
import { useReaderHotkeys } from "./use-reader-hotkeys";
import { useReaderPanels } from "./use-reader-panels";
import { useRefreshMessages } from "./use-refresh-messages";
import { useSelectedPassages } from "./use-selected-passages";

const PANEL_ID = "reader-chat";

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
  const [currentPassage, setCurrentPassage] = useState<ReaderPassage | null>(null);
  const [currentPage, setCurrentPage] = useCurrentPage(document.id);
  const [questionFocusRequest, setQuestionFocusRequest] = useState(0);
  const reader = useRef<DocumentReaderHandle>(null);
  const readerColumn = useRef<HTMLDivElement>(null);
  let focusOnLoadKey: string | null = document.id;
  if (initialConversationId !== null) {
    focusOnLoadKey = null;
  }
  const focusReader = useFocusReader(readerColumn, focusOnLoadKey);
  const course = useCourseNavigation(document.id);
  const notesEditor = useNotesEditor(document.course_id);
  const refreshMessages = useRefreshMessages();
  const leaveGuard = useLeaveGuard(notesEditor.hasUnsaved);
  useReaderHotkeys(readerColumn, { toggleShelf: panels.toggleShelf, openChat, refocus, goToNeighbour });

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

  const notes = (
    <NotesPanel
      courseId={document.course_id}
      documentId={document.id}
      editor={notesEditor}
      onDeleted={refreshMessages}
    />
  );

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
      </ReaderHeader>
      <main
        ref={containerRef}
        id="main-content"
        tabIndex={-1}
        style={panels.widths}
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
            onCapture={passages.capture}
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
              courseId={document.course_id}
              initialConversationId={initialConversationId}
              reader={{
                selections: passages.selections,
                currentPassage,
                page: currentPage,
                fileType: document.file_type,
                onRemoveSelection: passages.remove,
              }}
              questionFocusRequest={questionFocusRequest}
              activeTool={panels.activeTool}
              onToolChange={panels.setActiveTool}
              notes={notes}
              onClose={chat.close}
            />
          )}
        </aside>
      </main>
      <LeaveModal isOpen={leaveGuard.isAsking} onStay={leaveGuard.stay} onLeave={leaveGuard.leave} />
    </div>
  );
}
