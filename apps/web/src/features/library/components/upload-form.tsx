"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Upload } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";

import { type UploadStage, useUploadDocument } from "../api/upload-document";

const uploadFormSchema = z.object({
  files: z.custom<FileList>((value) => value instanceof FileList && value.length > 0, "Choose a file to upload."),
});

type UploadFormValues = z.infer<typeof uploadFormSchema>;

const stageLabels: Record<UploadStage, string> = {
  preparing: "Preparing upload…",
  uploading: "Uploading…",
  checking: "Checking file…",
};

export function UploadForm() {
  const [expanded, setExpanded] = useState(false);
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [progress, setProgress] = useState(0);
  const form = useForm<UploadFormValues>({ resolver: zodResolver(uploadFormSchema) });
  const uploadDocument = useUploadDocument({
    mutationConfig: {
      onSuccess: () => form.reset(),
      onSettled: () => setStage(null),
    },
  });

  function submit(values: UploadFormValues) {
    setProgress(0);
    uploadDocument.mutate({ file: values.files[0], onStageChange: setStage, onProgress: setProgress });
  }

  const isBusy = uploadDocument.isPending;
  const fileError = form.formState.errors.files?.message;

  return (
    <div className="relative">
      <Button
        variant="primary"
        aria-expanded={expanded}
        aria-controls="library-upload"
        onClick={() => setExpanded(!expanded)}
      >
        <Upload />
        Upload document
      </Button>
      <form
        id="library-upload"
        hidden={!expanded}
        onSubmit={form.handleSubmit(submit)}
        className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2.5rem)] space-y-3 rounded-floating border border-line-strong bg-surface-elevated p-4 shadow-floating"
      >
        <Label className="block" htmlFor="document-file">
          Choose a PDF or text file
        </Label>
        <input
          className="w-full min-w-0 text-sm text-fg-secondary file:mr-3 file:h-7 file:rounded-control file:border-0 file:bg-button-secondary file:px-2 file:text-sm file:font-medium file:text-button-secondary-fg disabled:text-fg-disabled"
          id="document-file"
          type="file"
          disabled={isBusy}
          {...form.register("files", { onChange: () => uploadDocument.reset() })}
        />
        <Button type="submit" variant="primary" size="sm" disabled={isBusy}>
          Upload
        </Button>
        {fileError && <p className="text-danger">{fileError}</p>}
        {stage && stage !== "uploading" && (
          <p role="status" className="text-fg-muted">
            {stageLabels[stage]}
          </p>
        )}
        {stage === "uploading" && (
          <progress aria-label="Upload progress" className="block h-1 w-full accent-fg" max={100} value={progress} />
        )}
        {uploadDocument.isSuccess && (
          <Alert variant="success">
            <AlertDescription>Upload complete.</AlertDescription>
          </Alert>
        )}
        {uploadDocument.error && (
          <Alert variant="destructive">
            <AlertDescription>{uploadDocument.error.message}</AlertDescription>
          </Alert>
        )}
      </form>
    </div>
  );
}
