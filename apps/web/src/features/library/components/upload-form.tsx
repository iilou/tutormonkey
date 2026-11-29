"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";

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
    <div className="max-w-full sm:ml-auto sm:text-right lg:mt-3">
      <button
        type="button"
        className="button button-primary min-h-10.5 px-5 lg:min-w-47"
        aria-expanded={expanded}
        aria-controls="library-upload"
        onClick={() => setExpanded(!expanded)}
      >
        Upload document
      </button>
      <form
        id="library-upload"
        hidden={!expanded}
        onSubmit={form.handleSubmit(submit)}
        className="mt-3 w-88 max-w-full space-y-3 rounded-lg border bg-card p-4 text-left"
      >
        <label className="block text-sm font-medium" htmlFor="document-file">
          Choose a PDF or text file
        </label>
        <input
          className="w-full min-w-0 text-sm file:mr-2 file:rounded-md file:border file:bg-secondary file:px-2 file:py-1 disabled:opacity-60"
          id="document-file"
          type="file"
          disabled={isBusy}
          {...form.register("files", { onChange: () => uploadDocument.reset() })}
        />
        <button type="submit" disabled={isBusy} className="button button-primary">
          Upload
        </button>
        {fileError && <p className="text-sm text-destructive">{fileError}</p>}
        {stage && stage !== "uploading" && (
          <p role="status" className="text-sm">
            {stageLabels[stage]}
          </p>
        )}
        {stage === "uploading" && (
          <progress aria-label="Upload progress" className="block w-full accent-primary" max={100} value={progress} />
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
