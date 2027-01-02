"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";

import { downloadDocument } from "../api/download-document";

const fileFormats = {
  pdf: { extension: ".pdf", mimeType: "application/pdf" },
  slides: {
    extension: ".pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  },
};

export function DownloadDocumentButton({ document, compact = false }: {
  document: DocumentMetadata;
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const download = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const bytes = await downloadDocument({
        queryClient,
        documentId: document.id,
        size: document.file_size,
        signal: new AbortController().signal,
      });
      const { extension, mimeType } = fileFormats[document.file_type];
      const name = document.display_name.replace(/[\\/:*?"<>|]/g, "_");
      const filename = name.toLowerCase().endsWith(extension) ? name : name + extension;
      saveDownload(new Blob([bytes], { type: mimeType }), filename);
    },
  });
  const label = download.isPending ? "Downloading…" : "Download";

  return (
    <Button
      variant={compact ? "ghost" : "secondary"}
      size="md"
      className={cn(compact && "rounded-control max-sm:aspect-square max-sm:px-0")}
      aria-label={download.isPending ? "Downloading document" : "Download document"}
      title={label}
      disabled={download.isPending}
      onClick={() => download.mutate()}
    >
      {download.isPending ? <LoaderCircle className="animate-spin" /> : <Download />}
      <span className={cn(compact && "hidden sm:inline")}>{label}</span>
    </Button>
  );
}

function saveDownload(file: Blob, filename: string) {
  const url = URL.createObjectURL(file);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = filename;
  window.document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Give the browser time to begin reading the file.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
