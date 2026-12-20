"use client";

import { X } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { type TabItem, TabPanel, Tabs } from "@/components/ui/tabs";
import { useAnnotations } from "@/features/annotations/api/get-annotations";
import { AnnotationsList } from "@/features/annotations/components/annotations-list";
import { SaveAnnotationButton } from "@/features/annotations/components/save-annotation-button";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { useCourses } from "@/features/courses/api/get-courses";
import { courseOfDocument } from "@/features/courses/utils/course-of-document";
import { useCredits } from "@/features/credits/api/get-credits";
import { CreditIcon } from "@/features/credits/components/credit-icon";
import type { DocumentLocation, FileType, ReaderPassage } from "@/types/api";

type Tab = "Chat" | "Annotations";

const TAB_PREFIX = "reader";

type DocumentSidePanelProps = {
  documentId: string;
  initialConversationId: string | null;
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  fileType: FileType;
  focusQuestion: boolean;
  onQuestionFocused: () => void;
  onClose: () => void;
  onRemoveSelection: (passage: ReaderPassage) => void;
  onGoToLocation: (location: DocumentLocation) => void;
};

export function DocumentSidePanel({
  documentId,
  initialConversationId,
  selections,
  currentPassage,
  fileType,
  focusQuestion,
  onQuestionFocused,
  onClose,
  onRemoveSelection,
  onGoToLocation,
}: DocumentSidePanelProps) {
  const [activeTab, setActiveTab] = useState<Tab>("Chat");
  const [seenFocusQuestion, setSeenFocusQuestion] = useState(focusQuestion);
  if (focusQuestion !== seenFocusQuestion) {
    setSeenFocusQuestion(focusQuestion);
    if (focusQuestion) {
      setActiveTab("Chat");
    }
  }
  const annotationsQuery = useAnnotations({ documentId });
  const annotations = annotationsQuery.data ?? [];
  const savedMessageIds = new Set(annotations.map((annotation) => annotation.message_id));
  const coursesQuery = useCourses();
  const creditsQuery = useCredits();
  const course = courseOfDocument(coursesQuery.data ?? [], documentId);
  const scopeCourses = course ? [course] : [];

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
        <ChatPanel
          documentId={documentId}
          initialConversationId={initialConversationId}
          scopeCourses={scopeCourses}
          selections={selections}
          currentPassage={currentPassage}
          fileType={fileType}
          focusQuestion={focusQuestion}
          onQuestionFocused={onQuestionFocused}
          onRemoveSelection={onRemoveSelection}
          modelIcon={<CreditIcon />}
          onReplyFinished={() => creditsQuery.refetch()}
          renderMessageAction={(message) =>
            annotationsQuery.isSuccess && (
              <SaveAnnotationButton
                documentId={documentId}
                messageId={message.id}
                isSaved={savedMessageIds.has(message.id)}
              />
            )
          }
        />
      </TabPanel>
      <TabPanel
        idPrefix={TAB_PREFIX}
        tab="Annotations"
        activeTab={activeTab}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-6"
      >
        <AnnotationsList documentId={documentId} onGoToLocation={onGoToLocation} />
      </TabPanel>
    </div>
  );
}
