"use client";

import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { type TabItem, TabPanel, Tabs } from "@/components/ui/tabs";
import { useNotes } from "@/features/notes/api/get-notes";
import { NotesPanel } from "@/features/notes/components/notes-panel";
import { SaveNoteButton } from "@/features/notes/components/save-note-button";
import { MESSAGES_QUERY_KEY } from "@/features/chat/api/get-messages";
import type { ChatReader } from "@/features/chat/components/chat-panel";
import { useCourses } from "@/features/courses/api/get-courses";
import { courseOfDocument } from "@/features/courses/utils/course-of-document";
import { useCredits } from "@/features/credits/api/get-credits";
import { CreditIcon } from "@/features/credits/components/credit-icon";
import type { DocumentLocation } from "@/types/api";

import { DocumentChat } from "./document-chat";

type Tab = "Chat" | "Notes";

const TAB_PREFIX = "reader";

type DocumentSidePanelProps = {
  documentId: string;
  initialConversationId: string | null;
  initialChatCourseId: string | null;
  reader: ChatReader;
  questionFocusRequest: number;
  onUnsavedChange: (hasUnsaved: boolean) => void;
  onClose: () => void;
  onGoToLocation: (location: DocumentLocation) => void;
};

export function DocumentSidePanel({
  documentId,
  initialConversationId,
  initialChatCourseId,
  reader,
  questionFocusRequest,
  onUnsavedChange,
  onClose,
  onGoToLocation,
}: DocumentSidePanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>("Chat");
  const [seenFocusRequest, setSeenFocusRequest] = useState(questionFocusRequest);
  if (questionFocusRequest !== seenFocusRequest) {
    setSeenFocusRequest(questionFocusRequest);
    setActiveTab("Chat");
  }
  const queryClient = useQueryClient();
  const notesQuery = useNotes({ documentId });
  const notes = notesQuery.data ?? [];
  const coursesQuery = useCourses();
  const creditsQuery = useCredits();
  const course = courseOfDocument(coursesQuery.data ?? [], documentId);
  const scopeCourses = course ? [course] : [];

  function refreshMessages() {
    return queryClient.invalidateQueries({ queryKey: MESSAGES_QUERY_KEY });
  }

  let notesBadge: number | undefined;
  if (notes.length > 0) {
    notesBadge = notes.length;
  }
  const tabs: TabItem<Tab>[] = [
    { id: "Chat", label: "Chat" },
    { id: "Notes", label: "Notes", badge: notesBadge },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-3 sm:px-4">
        <Tabs
          variant="segmented"
          isCompact
          label="Document tools"
          idPrefix={TAB_PREFIX}
          tabs={tabs}
          activeTab={activeTab}
          onChange={setActiveTab}
        />
        <IconButton label="Close document tools" size="sm" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <TabPanel idPrefix={TAB_PREFIX} tab="Chat" activeTab={activeTab} className="min-h-0 flex-1 overflow-auto">
        <DocumentChat
          documentId={documentId}
          initialConversationId={initialConversationId}
          initialCourseId={initialChatCourseId}
          scopeCourses={scopeCourses}
          reader={reader}
          questionFocusRequest={questionFocusRequest}
          modelIcon={<CreditIcon />}
          onReplyFinished={() => creditsQuery.refetch()}
          renderMessageAction={(message) => {
            if (message.is_quiz_intro) {
              return null;
            }
            return (
              <SaveNoteButton
                messageId={message.id}
                savedNote={message.note}
                openDocumentId={documentId}
                openPage={reader.page}
                onSaved={refreshMessages}
              />
            );
          }}
        />
      </TabPanel>
      <TabPanel
        idPrefix={TAB_PREFIX}
        tab="Notes"
        activeTab={activeTab}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-6"
      >
        <NotesPanel
          key={documentId}
          documentId={documentId}
          fileType={reader.fileType}
          currentPage={reader.page}
          onGoToLocation={onGoToLocation}
          onUnsavedChange={onUnsavedChange}
          onDeleted={refreshMessages}
        />
      </TabPanel>
    </div>
  );
}
