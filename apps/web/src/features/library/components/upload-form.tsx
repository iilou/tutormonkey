"use client";

import { Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";

import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";

import { type UploadStage, useUploadDocument } from "../api/upload-document";

const ACCEPTED_FILES = ".pdf,.pptx";

export const MAX_FILES = 10;
export const MAX_FILE_MEGABYTES = 25;
export const MAX_FILE_BYTES = MAX_FILE_MEGABYTES * 1024 * 1024;

const stageLabels: Record<UploadStage, string> = {
  preparing: "Preparing upload…",
  uploading: "Uploading",
  checking: "Checking file…",
};

type BatchPosition = {
  current: number;
  total: number;
};

type UploadFormProps = {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  courseId?: string;
  onUploaded?: () => void;
};

export function UploadForm({
  label = "Upload documents",
  variant = "primary",
  size = "lg",
  courseId,
  onUploaded,
}: UploadFormProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [progress, setProgress] = useState(0);
  const [position, setPosition] = useState<BatchPosition>({ current: 0, total: 0 });
  const [errors, setErrors] = useState<string[]>([]);
  const uploadDocument = useUploadDocument();

  async function uploadChosenFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) {
      return;
    }

    const isOverFileLimit = files.length > MAX_FILES;
    if (isOverFileLimit) {
      setErrors([`Choose at most ${MAX_FILES} files at a time.`]);
      return;
    }

    const oversizedFiles = files.filter((file) => file.size > MAX_FILE_BYTES);
    const acceptedFiles = files.filter((file) => file.size <= MAX_FILE_BYTES);
    setErrors(oversizedFiles.map((file) => `${file.name}: Files can be at most ${MAX_FILE_MEGABYTES} MB.`));

    setIsBusy(true);
    for (const [index, file] of acceptedFiles.entries()) {
      setPosition({ current: index + 1, total: acceptedFiles.length });
      setProgress(0);
      await uploadOneFile(file);
    }
    setStage(null);
    setIsBusy(false);
  }

  async function uploadOneFile(file: File) {
    try {
      await uploadDocument.mutateAsync({ file, courseId, onStageChange: setStage, onProgress: setProgress });
      onUploaded?.();
    } catch (error) {
      const message = describeError(error);
      setErrors((previous) => [...previous, `${file.name}: ${message}`]);
    }
  }

  let buttonLabel = label;
  if (stage) {
    buttonLabel = describeProgress(stage, progress, position);
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILES}
        aria-label="Choose up to 10 PDF or PowerPoint files"
        className="hidden"
        onChange={uploadChosenFiles}
      />
      <Button variant={variant} size={size} disabled={isBusy} onClick={() => inputRef.current?.click()}>
        <Upload />
        <span aria-live="polite" className="tabular-nums">
          {buttonLabel}
        </span>
      </Button>
      {errors.length > 0 && (
        <ul role="alert" className="flex flex-col items-end gap-1 text-danger">
          {errors.map((error, index) => (
            <li key={`${index}-${error}`}>{error}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function describeProgress(stage: UploadStage, progress: number, position: BatchPosition) {
  let label = stageLabels[stage];
  if (stage === "uploading") {
    label = `Uploading ${progress}%`;
  }

  const isBatch = position.total > 1;
  if (isBatch) {
    label = `${position.current} of ${position.total} · ${label}`;
  }
  return label;
}

function describeError(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  return "The upload failed. Try again.";
}
