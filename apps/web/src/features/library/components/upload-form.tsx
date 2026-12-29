"use client";

import { Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";

import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { notifyError } from "@/lib/notifications";

import type { UploadStage } from "../api/upload-document";
import { type UploadProgress, useUploadBatch } from "../hooks/use-upload-batch";

const ACCEPTED_FILES = ".pdf,.pptx";

export const MAX_FILES = 10;
export const MAX_FILE_MEGABYTES = 25;
export const MAX_FILE_BYTES = MAX_FILE_MEGABYTES * 1024 * 1024;

const stageLabels: Record<UploadStage, string> = {
  preparing: "Preparing upload…",
  uploading: "Uploading",
  checking: "Checking file…",
};

type UploadFormProps = {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  courseId?: string;
};

export function UploadForm({
  label = "Upload documents",
  variant = "primary",
  size = "xl",
  courseId,
}: UploadFormProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const { uploadBatch, progress } = useUploadBatch(courseId);

  async function uploadChosenFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) {
      return;
    }

    const isOverFileLimit = files.length > MAX_FILES;
    if (isOverFileLimit) {
      notifyError(`Choose at most ${MAX_FILES} files at a time.`);
      return;
    }

    const oversizedFiles = files.filter((file) => file.size > MAX_FILE_BYTES);
    const acceptedFiles = files.filter((file) => file.size <= MAX_FILE_BYTES);
    for (const file of oversizedFiles) {
      notifyError(`${file.name}: Files can be at most ${MAX_FILE_MEGABYTES} MB.`);
    }

    setIsBusy(true);
    await uploadBatch(acceptedFiles);
    setIsBusy(false);
  }

  let buttonLabel = label;
  if (progress) {
    buttonLabel = describeProgress(progress);
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILES}
        aria-label={`Choose up to ${MAX_FILES} PDF or PowerPoint files`}
        className="hidden"
        onChange={uploadChosenFiles}
      />
      <Button variant={variant} size={size} disabled={isBusy} onClick={() => inputRef.current?.click()}>
        <Upload />
        <span aria-live="polite" className="tabular-nums">
          {buttonLabel}
        </span>
      </Button>
    </div>
  );
}

function describeProgress({ stage, percent, current, total }: UploadProgress) {
  let label = stageLabels[stage];
  if (stage === "uploading") {
    label = `Uploading ${percent}%`;
  }

  const isBatch = total > 1;
  if (isBatch) {
    label = `${current} of ${total} · ${label}`;
  }
  return label;
}
