"use client";

import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { type TabItem, TabPanel, Tabs } from "@/components/ui/tabs";
import { useAnnotations } from "@/features/annotations/api/get-annotations";
import { AnnotationsPanel } from "@/features/annotations/components/annotations-panel";
import { SaveAnnotationButton } from "@/features/annotations/components/save-annotation-button";
import { MESSAGES_QUERY_KEY } from "@/features/chat/api/get-messages";
import type { ChatReader } from "@/features/chat/components/chat-panel";
import { useCourses } from "@/features/courses/api/get-courses";
import { courseOfDocument } from "@/features/courses/utils/course-of-document";
import { useCredits } from "@/features/credits/api/get-credits";
import { CreditIcon } from "@/features/credits/components/credit-icon";
import type { DocumentLocation } from "@/types/api";

import { DocumentChat } from "./document-chat";

type Tab = "Chat" | "Annotations";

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
  const annotationsQuery = useAnnotations({ documentId });
  const annotations = annotationsQuery.data ?? [];
  const coursesQuery = useCourses();
  const creditsQuery = useCredits();
  const course = courseOfDocument(coursesQuery.data ?? [], documentId);
  const scopeCourses = course ? [course] : [];

  function refreshMessages() {
    return queryClient.invalidateQueries({ queryKey: MESSAGES_QUERY_KEY });
  }

  let annotationsBadge: number | undefined;
  if (annotations.length > 0) {
    annotationsBadge = annotations.length;
  }
  const tabs: TabItem<Tab>[] = [
    { id: "Chat", label: "Chat" },
    { id: "Annotations", label: "Annotations", badge: annotationsBadge },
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
              <SaveAnnotationButton
                messageId={message.id}
                savedAnnotation={message.annotation}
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
        tab="Annotations"
        activeTab={activeTab}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-6"
      >
        <AnnotationsPanel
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
