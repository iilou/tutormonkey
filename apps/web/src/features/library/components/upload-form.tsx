"use client";

import { Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import { type UploadStage, useUploadDocument } from "../api/upload-document";

const stageLabels: Record<UploadStage, string> = {
  preparing: "Preparing upload…",
  uploading: "Uploading",
  checking: "Checking file…",
};

export function UploadForm() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [progress, setProgress] = useState(0);
  const uploadDocument = useUploadDocument({
    mutationConfig: {
      onSettled: () => setStage(null),
    },
  });

  function uploadChosenFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setProgress(0);
    uploadDocument.mutate({ file, onStageChange: setStage, onProgress: setProgress });
  }

  const isBusy = uploadDocument.isPending;
  let buttonLabel = "Upload document";
  if (stage) {
    buttonLabel = stageLabels[stage];
  }
  if (stage === "uploading") {
    buttonLabel = `Uploading ${progress}%`;
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <input
        ref={inputRef}
        type="file"
        aria-label="Choose a PDF or text file"
        className="hidden"
        onChange={uploadChosenFile}
      />
      <Button variant="primary" disabled={isBusy} onClick={() => inputRef.current?.click()}>
        <Upload />
        <span aria-live="polite" className="tabular-nums">
          {buttonLabel}
        </span>
      </Button>
      {uploadDocument.error && (
        <p role="alert" className="text-danger">
          {uploadDocument.error.message}
        </p>
      )}
    </div>
  );
}
