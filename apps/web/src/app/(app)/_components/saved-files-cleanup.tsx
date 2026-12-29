"use client";

import { useEffect } from "react";

import { useDocuments } from "@/features/library/api/get-documents";
import { keepOnlySavedFiles } from "@/lib/saved-files";

export function SavedFilesCleanup() {
  const { data: documents } = useDocuments({ queryConfig: { enabled: false } });

  useEffect(() => {
    if (documents) {
      void keepOnlySavedFiles(documents.map((document) => document.id));
    }
  }, [documents]);

  return null;
}
