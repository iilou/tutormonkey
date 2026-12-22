"use client";

import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import type { FileType, Message, ReaderPassage } from "@/types/api";

import { useConversations } from "../api/get-conversations";
import { useModels } from "../api/get-models";
import { courseScopeId, toChatScope } from "../utils/chat-scope";
import { ChatContextPreview } from "./chat-context-preview";
import { ConversationChat } from "./conversation-chat";
import { ConversationMenu } from "./conversation-menu";
import { ConversationTitleForm } from "./conversation-title-form";
import { ModelSelect } from "./model-select";
import { DEFAULT_SCOPE_ID, type ScopeCourse, ScopeSelect } from "./scope-select";

export type ChatReader = {
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  fileType: FileType;
  onRemoveSelection: (passage: ReaderPassage) => void;
};

type ChatPanelProps = {
  documentId: string;
  initialConversationId?: string | null;
  initialCourseId?: string | null;
  scopeCourses: ScopeCourse[];
  reader: ChatReader;
  questionFocusRequest?: number;
  renderMessageAction: (message: Message) => ReactNode;
  modelIcon?: ReactNode;
  onReplyFinished?: () => void;
};

export function ChatPanel({
  documentId,
  initialConversationId = null,
  initialCourseId = null,
  scopeCourses,
  reader,
  questionFocusRequest = 0,
  renderMessageAction,
  modelIcon,
  onReplyFinished,
}: ChatPanelProps) {
  const conversationsQuery = useConversations();
  const modelsQuery = useModels();
  const [selectedConversationId, setSelectedConversationId] = useState(initialConversationId ?? "");
  const [selectedModelId, setSelectedModelId] = useState("");
  const [selectedScopeId, setSelectedScopeId] = useState(() => startingScopeId(initialCourseId));
  const [editing, setEditing] = useState<"create" | "rename" | null>(null);
  const [isPageExcluded, setIsPageExcluded] = useState(false);
  const [handledFocusRequest, setHandledFocusRequest] = useState(0);
  const isFocusPending = questionFocusRequest !== handledFocusRequest;

  const conversations = conversationsQuery.data ?? [];
  const activeConversation = conversations.find((item) => item.id === selectedConversationId) ?? conversations[0];
  const models = modelsQuery.data ?? [];
  const selectedModel = models.find((item) => item.id === selectedModelId) ?? models[0];
  const isPageIncluded = !isPageExcluded;
  const context = chooseContext(reader.selections, reader.currentPassage, isPageIncluded);
  const scope = toChatScope(selectedScopeId, scopeCourses);
  const hasLoaded = conversationsQuery.isSuccess && modelsQuery.isSuccess;
  const hasNoQuestionBox = hasLoaded && (!activeConversation || !selectedModel);

  if (isFocusPending && hasNoQuestionBox) {
    setHandledFocusRequest(questionFocusRequest);
  }

  let emptyModelLabel = "No models available";
  if (modelsQuery.isPending) {
    emptyModelLabel = "Loading models…";
  }

  const contextPreview = (
    <ChatContextPreview
      selections={reader.selections}
      currentPassage={reader.currentPassage}
      fileType={reader.fileType}
      isPageIncluded={isPageIncluded}
      onRemove={reader.onRemoveSelection}
      onTogglePage={() => setIsPageExcluded(!isPageExcluded)}
    />
  );
  const modelControl = (
    <div className="flex min-w-0 items-center gap-1">
      <ModelSelect
        models={models}
        selectedModel={selectedModel}
        onSelect={setSelectedModelId}
        emptyLabel={emptyModelLabel}
        leadingIcon={modelIcon}
      />
      <ScopeSelect courses={scopeCourses} selectedScopeId={selectedScopeId} onSelect={setSelectedScopeId} />
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      {conversationsQuery.isPending && (
        <p role="status" className="px-4 py-3 text-fg-muted sm:px-6">
          Loading conversations…
        </p>
      )}
      {conversationsQuery.isError && (
        <p role="alert" className="px-4 py-3 text-danger sm:px-6">
          Couldn’t load conversations.{" "}
          <Button variant="link" onClick={() => conversationsQuery.refetch()}>
            Retry conversations
          </Button>
        </p>
      )}
      {conversationsQuery.isSuccess && (
        <div className="shrink-0 px-4 pt-3 pb-2 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            {activeConversation && (
              <ConversationMenu
                conversations={conversations}
                activeConversation={activeConversation}
                disabled={editing !== null}
                onSelect={setSelectedConversationId}
                onRename={() => setEditing("rename")}
                onDeleted={() => setSelectedConversationId("")}
              />
            )}
            {!activeConversation && <p className="text-fg-muted">No conversations yet.</p>}
            {!editing && (
              <Button size="sm" variant="secondary" onClick={() => setEditing("create")}>
                <Plus />
                New chat
              </Button>
            )}
          </div>
          {editing && (
            <ConversationTitleForm
              mode={editing}
              conversation={activeConversation}
              onDone={(conversation) => {
                if (conversation) {
                  setSelectedConversationId(conversation.id);
                }
                setEditing(null);
              }}
            />
          )}
        </div>
      )}
      {activeConversation && (
        <ConversationChat
          key={activeConversation.id}
          conversationId={activeConversation.id}
          documentId={documentId}
          model={selectedModel}
          scope={scope}
          context={context}
          contextPreview={contextPreview}
          onSent={() => setIsPageExcluded(false)}
          onReplyFinished={onReplyFinished}
          modelControl={modelControl}
          focusQuestion={isFocusPending}
          onQuestionFocused={() => setHandledFocusRequest(questionFocusRequest)}
          renderMessageAction={renderMessageAction}
        />
      )}
      {!activeConversation && (
        <Surface variant="floating" padding="sm" className="mx-4 mt-auto mb-4 space-y-3 sm:mx-6">
          {contextPreview}
          {modelControl}
        </Surface>
      )}
    </div>
  );
}

function startingScopeId(courseId: string | null) {
  if (courseId === null) {
    return DEFAULT_SCOPE_ID;
  }
  return courseScopeId(courseId);
}

function chooseContext(selections: ReaderPassage[], currentPassage: ReaderPassage | null, isPageIncluded: boolean) {
  if (currentPassage && isPageIncluded) {
    return [currentPassage, ...selections];
  }
  return selections;
}
