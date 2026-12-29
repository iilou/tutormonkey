import { useState } from "react";

import type { FileType, MessageScope, ReaderPassage } from "@/types/api";

import { useModels } from "../api/get-models";

export type ChatReader = {
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  fileType: FileType;
  page: number;
  onRemoveSelection: (passage: ReaderPassage) => void;
};

export type Composer = ReturnType<typeof useComposer>;

export type AskSettings = Pick<Composer, "model" | "scope" | "page" | "context" | "includePage">;

export function useComposer(reader: ChatReader, defaultScope: MessageScope) {
  const modelsQuery = useModels();
  const [selectedModelId, selectModel] = useState("");
  const [chosenScope, selectScope] = useState<MessageScope | null>(null);
  const [isPageExcluded, setIsPageExcluded] = useState(false);
  const models = modelsQuery.data ?? [];
  const isPageIncluded = !isPageExcluded;

  return {
    modelsQuery,
    models,
    model: models.find((item) => item.id === selectedModelId) ?? models[0],
    selectModel,
    scope: chosenScope ?? defaultScope,
    selectScope,
    page: reader.page,
    context: chooseContext(reader, isPageIncluded),
    isPageIncluded,
    togglePage: () => setIsPageExcluded(isPageIncluded),
    includePage: () => setIsPageExcluded(false),
  };
}

function chooseContext({ selections, currentPassage }: ChatReader, isPageIncluded: boolean) {
  if (currentPassage && isPageIncluded) {
    return [currentPassage, ...selections];
  }
  return selections;
}
