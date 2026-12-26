"use client";

import { type ReactNode, useState } from "react";

import { LoadError } from "@/components/ui/load-error";
import { Surface } from "@/components/ui/surface";
import type { ChatModel, FileType, Message, ReaderPassage } from "@/types/api";

import { useModels } from "../api/get-models";
import type { ActiveConversation } from "../hooks/use-active-conversation";
import { courseScopeId, toChatScope } from "../utils/chat-scope";
import type { QuizRequest } from "../utils/quiz-request";
import type { TranscriptCard } from "../utils/transcript";
import { ChatContextPreview } from "./chat-context-preview";
import { ComposerMessages } from "./composer-messages";
import { ConversationChat } from "./conversation-chat";
import { ConversationHeader } from "./conversation-header";
import { ModelSelect } from "./model-select";
import { DEFAULT_SCOPE_ID, type ScopeCourse, ScopeSelect } from "./scope-select";

export type ChatReader = {
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  fileType: FileType;
  page: number;
  onRemoveSelection: (passage: ReaderPassage) => void;
};

export type ComposerControls = {
  model: ChatModel | undefined;
  modelControl: ReactNode;
};

type ChatPanelProps = {
  documentId: string;
  conversation: ActiveConversation;
  initialCourseId?: string | null;
  scopeCourses: ScopeCourse[];
  reader: ChatReader;
  questionFocusRequest?: number;
  renderMessageAction: (message: Message) => ReactNode;
  modelIcon?: ReactNode;
  onReplyFinished?: () => void;
  cards?: TranscriptCard[];
  canStartQuiz?: boolean;
  onStartQuiz?: (request: QuizRequest) => Promise<boolean>;
  composerNotice?: string;
  renderComposer?: (controls: ComposerControls) => ReactNode;
};

export function ChatPanel({
  documentId,
  conversation,
  initialCourseId = null,
  scopeCourses,
  reader,
  questionFocusRequest = 0,
  renderMessageAction,
  modelIcon,
  onReplyFinished,
  cards,
  canStartQuiz = false,
  onStartQuiz,
  composerNotice = "",
  renderComposer,
}: ChatPanelProps) {
  const { conversationsQuery, activeConversation } = conversation;
  const modelsQuery = useModels();
  const [selectedModelId, setSelectedModelId] = useState("");
  const [selectedScopeId, setSelectedScopeId] = useState(() => startingScopeId(initialCourseId));
  const [isPageExcluded, setIsPageExcluded] = useState(false);
  const [handledFocusRequest, setHandledFocusRequest] = useState(0);
  const isFocusPending = questionFocusRequest !== handledFocusRequest;

  const models = modelsQuery.data ?? [];
  const selectedModel = models.find((item) => item.id === selectedModelId) ?? models[0];
  const isPageIncluded = !isPageExcluded;
  const context = chooseContext(reader.selections, reader.currentPassage, isPageIncluded);
  const scope = toChatScope(selectedScopeId, scopeCourses);
  const hasLoaded = conversationsQuery.isSuccess && modelsQuery.isSuccess;
  const hasCustomComposer = renderComposer !== undefined;
  const hasNoQuestionBox = hasLoaded && (!activeConversation || !selectedModel || hasCustomComposer);

  if (isFocusPending && hasNoQuestionBox) {
    setHandledFocusRequest(questionFocusRequest);
  }

  let startWholeQuiz: (() => void) | undefined;
  if (onStartQuiz) {
    startWholeQuiz = () => {
      if (selectedModel) {
        void onStartQuiz({ prompt: null, model: selectedModel.id });
      }
    };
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
  const modelSelect = (
    <ModelSelect
      models={models}
      selectedModel={selectedModel}
      onSelect={setSelectedModelId}
      emptyLabel={emptyModelLabel}
      leadingIcon={modelIcon}
    />
  );
  const modelControl = (
    <div className="flex min-w-0 items-center gap-1">
      {modelSelect}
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
        <LoadError
          message="Couldn’t load conversations."
          onRetry={conversationsQuery.refetch}
          className="mx-4 my-3 sm:mx-6"
        />
      )}
      {modelsQuery.isError && (
        <LoadError message="Couldn’t load the models." onRetry={modelsQuery.refetch} className="mx-4 my-3 sm:mx-6" />
      )}
      {conversationsQuery.isSuccess && (
        <ConversationHeader
          conversation={conversation}
          canStartQuiz={canStartQuiz && selectedModel !== undefined}
          onStartQuiz={startWholeQuiz}
        />
      )}
      {activeConversation && (
        <ConversationChat
          key={activeConversation.id}
          conversationId={activeConversation.id}
          documentId={documentId}
          page={reader.page}
          model={selectedModel}
          scope={scope}
          context={context}
          contextPreview={contextPreview}
          onSent={() => setIsPageExcluded(false)}
          onReplyFinished={onReplyFinished}
          modelControl={modelControl}
          cards={cards}
          notice={composerNotice}
          onStartQuiz={onStartQuiz}
          customComposer={renderComposer?.({ model: selectedModel, modelControl: modelSelect })}
          focusQuestion={isFocusPending}
          onQuestionFocused={() => setHandledFocusRequest(questionFocusRequest)}
          renderMessageAction={renderMessageAction}
        />
      )}
      {!activeConversation && (
        <div className="mx-4 mt-auto mb-4 space-y-2 sm:mx-6">
          <ComposerMessages notices={[composerNotice]} />
          <Surface variant="floating" padding="sm" className="space-y-3">
            {contextPreview}
            {modelControl}
          </Surface>
        </div>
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
