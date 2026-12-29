"use client";

import { X } from "lucide-react";
import { type MouseEvent, type ReactNode, useCallback } from "react";

import { IconButton } from "@/components/ui/button";
import { type TabItem, TabPanel, Tabs } from "@/components/ui/tabs";
import type { ChatReader } from "@/features/chat/hooks/use-composer";
import { useCourses } from "@/features/courses/api/get-courses";
import { useCredits } from "@/features/credits/api/get-credits";
import { CreditIcon } from "@/features/credits/components/credit-icon";
import { useNotes } from "@/features/notes/api/get-notes";
import { SaveNoteButton } from "@/features/notes/components/save-note-button";
import type { Message, MessageScope } from "@/types/api";

import { DocumentChat } from "./document-chat";
import type { DocumentTool } from "./use-reader-panels";
import { useRefreshMessages } from "./use-refresh-messages";

const TAB_PREFIX = "reader";

type DocumentSidePanelProps = {
  documentId: string;
  courseId: string;
  initialConversationId: string | null;
  reader: ChatReader;
  questionFocusRequest: number;
  activeTool: DocumentTool;
  onToolChange: (tool: DocumentTool) => void;
  notes: ReactNode;
  onShowNote: (noteId: string) => void;
  onChatClick: (event: MouseEvent<HTMLElement>) => void;
  onClose: () => void;
};

export function DocumentSidePanel({
  documentId,
  courseId,
  initialConversationId,
  reader,
  questionFocusRequest,
  activeTool,
  onToolChange,
  notes,
  onShowNote,
  onChatClick,
  onClose,
}: DocumentSidePanelProps) {
  const notesQuery = useNotes({ courseId });
  const coursesQuery = useCourses();
  const creditsQuery = useCredits();
  const refreshMessages = useRefreshMessages();

  const renderSaveButton = useCallback(
    (message: Message) => {
      if (message.is_quiz_intro) {
        return null;
      }
      return (
        <SaveNoteButton
          messageId={message.id}
          savedNote={message.note}
          openDocumentId={documentId}
          courseId={courseId}
          onChanged={refreshMessages}
          onShow={onShowNote}
        />
      );
    },
    [documentId, courseId, refreshMessages, onShowNote],
  );

  const isUnsorted = coursesQuery.data?.some((course) => course.id === courseId && course.is_unsorted);
  let defaultScope: MessageScope = "course";
  if (isUnsorted) {
    defaultScope = "document";
  }

  const tabs: TabItem<DocumentTool>[] = [{ id: "Chat", label: "Chat" }];
  if (notes) {
    tabs.push({ id: "Notes", label: "Notes", badge: notesQuery.data?.length || undefined });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-3 sm:px-4">
        <Tabs
          variant="segmented"
          isCompact
          label="Document tools"
          idPrefix={TAB_PREFIX}
          tabs={tabs}
          activeTab={activeTool}
          onChange={onToolChange}
        />
        <IconButton label="Close document tools" size="sm" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <TabPanel idPrefix={TAB_PREFIX} tab="Chat" activeTab={activeTool} className="min-h-0 flex-1 overflow-auto">
        <div data-pages-open-in-place onClickCapture={onChatClick} className="h-full">
          <DocumentChat
            documentId={documentId}
            initialConversationId={initialConversationId}
            defaultScope={defaultScope}
            reader={reader}
            questionFocusRequest={questionFocusRequest}
            modelIcon={<CreditIcon />}
            onReplyFinished={() => creditsQuery.refetch()}
            renderMessageAction={renderSaveButton}
          />
        </div>
      </TabPanel>
      {notes && (
        <TabPanel idPrefix={TAB_PREFIX} tab="Notes" activeTab={activeTool} className="min-h-0 flex-1">
          {notes}
        </TabPanel>
      )}
    </div>
  );
}
