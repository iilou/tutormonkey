import { useMutation } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { ReadingPosition } from "@/types/api";

type SaveReadingPositionInput = {
  documentId: string;
  position: ReadingPosition;
};

export function saveReadingPosition({ documentId, position }: SaveReadingPositionInput): Promise<void> {
  return api.put(`/documents/${documentId}/reading-position`, position, { keepalive: true });
}

type UseSaveReadingPositionOptions = {
  mutationConfig?: MutationConfig<typeof saveReadingPosition>;
};

export function useSaveReadingPosition({ mutationConfig }: UseSaveReadingPositionOptions = {}) {
  return useMutation({ ...mutationConfig, mutationFn: saveReadingPosition });
}
