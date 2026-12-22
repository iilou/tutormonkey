import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { DocumentMetadata } from "@/types/api";

import { getDocumentsQueryOptions } from "./get-documents";

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export const MAX_DOCUMENT_NAME_LENGTH = 255;

export const documentNameSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(MAX_DOCUMENT_NAME_LENGTH, `Use at most ${MAX_DOCUMENT_NAME_LENGTH} characters.`)
    .refine((name) => !CONTROL_CHARACTERS.test(name), "Remove line breaks and tabs."),
});

export type DocumentNameInput = z.infer<typeof documentNameSchema>;

type RenameDocumentInput = {
  documentId: string;
  data: DocumentNameInput;
};

export function renameDocument({ documentId, data }: RenameDocumentInput): Promise<DocumentMetadata> {
  return api.patch(`/documents/${documentId}`, data);
}

type UseRenameDocumentOptions = {
  mutationConfig?: MutationConfig<typeof renameDocument>;
};

export function useRenameDocument({ mutationConfig }: UseRenameDocumentOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (renamed, ...args) => {
      const documentsKey = getDocumentsQueryOptions().queryKey;
      queryClient.setQueryData<DocumentMetadata[]>(documentsKey, (documents) =>
        documents?.map((document) => {
          if (document.id === renamed.id) {
            return renamed;
          }
          return document;
        }),
      );
      queryClient.invalidateQueries({ queryKey: documentsKey });
      onSuccess?.(renamed, ...args);
    },
    ...restConfig,
    mutationFn: renameDocument,
  });
}
