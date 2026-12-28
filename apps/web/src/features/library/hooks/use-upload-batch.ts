import { useState } from "react";

import { type UploadStage, useUploadDocument } from "../api/upload-document";

export type UploadProgress = {
  stage: UploadStage;
  percent: number;
  current: number;
  total: number;
};

export function useUploadBatch(courseId?: string) {
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const uploadDocument = useUploadDocument();

  async function uploadBatch(files: File[]) {
    let batchCourseId = courseId;
    let hasKeptDocument = courseId !== undefined;

    for (const [index, file] of files.entries()) {
      const position = { current: index + 1, total: files.length };
      let isKept = false;
      await uploadDocument
        .mutateAsync({
          file,
          courseId: batchCourseId,
          batchTitles: files.slice(index).map((remaining) => remaining.name),
          onStageChange: (stage) => setProgress({ ...position, stage, percent: 0 }),
          onProgress: (percent) => setProgress({ ...position, stage: "uploading", percent }),
          onStarted: (startedCourseId) => {
            batchCourseId = startedCourseId;
            isKept = true;
          },
          onRejected: () => {
            isKept = false;
          },
        })
        .catch(() => {});
      hasKeptDocument = hasKeptDocument || isKept;
      if (!hasKeptDocument) {
        batchCourseId = undefined;
      }
    }
    setProgress(null);
  }

  return { uploadBatch, progress };
}
