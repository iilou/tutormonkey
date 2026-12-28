import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, ApiError } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { DocumentMetadata } from "@/types/api";
import { errorMessage } from "@/utils/error-message";

import { completeUpload } from "./complete-upload";
import { getCoursesQueryOptions } from "./get-courses";
import { getDocumentsQueryOptions } from "./get-documents";

const UPLOAD_TIMEOUT_MS = 300_000;
const REJECTED_FILE_STATUS = 422;

type UploadAuthorization = {
  document_id: string;
  course_id: string;
  upload_url: string;
  headers: Record<string, string>;
};

export type UploadStage = "preparing" | "uploading" | "checking";

type UploadDocumentInput = {
  file: File;
  courseId?: string;
  batchTitles?: string[];
  onStarted?: (courseId: string) => void;
  onRejected?: () => void;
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
  batchTitles,
  onStarted,
  onRejected,
  onStageChange,
  onProgress,
}: UploadDocumentInput): Promise<DocumentMetadata> {
  onStageChange("preparing");
  const authorization = await api.post<UploadAuthorization>("/documents/uploads", {
    title: file.name,
    file_size: file.size,
    course_id: courseId,
    batch_titles: courseId ? undefined : batchTitles,
  });
  onStarted?.(authorization.course_id);

  onStageChange("uploading");
  await sendFileToStorage(authorization, file, onProgress);

  onStageChange("checking");
  try {
    return await completeUpload(authorization.document_id);
  } catch (error) {
    const isRejectedFile = error instanceof ApiError && error.status === REJECTED_FILE_STATUS;
    if (isRejectedFile) {
      onRejected?.();
    }
    throw error;
  }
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
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onSettled?.(...args);
    },
    ...restConfig,
    mutationFn: uploadDocument,
  });
}
