import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { DocumentMetadata } from "@/types/api";
import { errorMessage } from "@/utils/error-message";

import { completeUpload } from "./complete-upload";
import { getDocumentsQueryOptions } from "./get-documents";

const UPLOAD_TIMEOUT_MS = 300_000;

type UploadAuthorization = {
  document_id: string;
  upload_url: string;
  headers: Record<string, string>;
};

export type UploadStage = "preparing" | "uploading" | "checking";

type UploadDocumentInput = {
  file: File;
  courseId?: string;
  onStageChange: (stage: UploadStage) => void;
  onProgress: (percent: number) => void;
};

export async function uploadDocument(input: UploadDocumentInput): Promise<DocumentMetadata> {
  try {
    return await sendDocument(input);
  } catch (error) {
    throw new Error(`${input.file.name}: ${errorMessage(error)}`, { cause: error });
  }
}

async function sendDocument({
  file,
  courseId,
  onStageChange,
  onProgress,
}: UploadDocumentInput): Promise<DocumentMetadata> {
  onStageChange("preparing");
  const authorization = await api.post<UploadAuthorization>("/documents/uploads", {
    title: file.name,
    file_size: file.size,
    course_id: courseId,
  });

  onStageChange("uploading");
  await sendFileToStorage(authorization, file, onProgress);

  onStageChange("checking");
  return completeUpload(authorization.document_id);
}

function sendFileToStorage(authorization: UploadAuthorization, file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error("The upload was interrupted. Try again."));

    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((100 * event.loaded) / event.total));
      }
    };
    request.onload = () => {
      const succeeded = request.status >= 200 && request.status < 300;
      if (succeeded) {
        resolve();
      } else {
        fail();
      }
    };
    request.onerror = fail;
    request.ontimeout = fail;
    request.onabort = fail;

    request.open("PUT", authorization.upload_url);
    request.timeout = UPLOAD_TIMEOUT_MS;
    for (const [name, value] of Object.entries(authorization.headers)) {
      request.setRequestHeader(name, value);
    }
    request.send(file);
  });
}

type UseUploadDocumentOptions = {
  mutationConfig?: MutationConfig<typeof uploadDocument>;
};

export function useUploadDocument({ mutationConfig }: UseUploadDocumentOptions = {}) {
  const queryClient = useQueryClient();
  const { onSettled, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSettled: (...args) => {
      queryClient.invalidateQueries({ queryKey: getDocumentsQueryOptions().queryKey });
      onSettled?.(...args);
    },
    ...restConfig,
    mutationFn: uploadDocument,
  });
}
