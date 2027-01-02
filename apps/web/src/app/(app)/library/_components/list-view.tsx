"use client";

import { useState } from "react";

import { DeleteDocumentButton } from "@/features/library/components/delete-document-button";
import { DocumentDetails } from "@/features/library/components/document-details";
import { DocumentRow } from "@/features/library/components/document-row";
import { DocumentContents } from "@/features/reader/components/document-contents";
import { DownloadDocumentButton } from "@/features/reader/components/download-document-button";
import type { DocumentMetadata } from "@/types/api";

export function ListView({ documents }: { documents: DocumentMetadata[] }) {
  const [openDocumentId, setOpenDocumentId] = useState<string | null>(null);

  function toggle(documentId: string) {
    setOpenDocumentId((current) => (current === documentId ? null : documentId));
  }

  return (
    <ul aria-label="Documents" className="flex flex-col gap-2">
      {documents.map((document) => (
        <DocumentRow
          key={document.id}
          document={document}
          isOpen={document.id === openDocumentId}
          onOpenChange={() => toggle(document.id)}
        >
          <DocumentDetails
            document={document}
            contents={<DocumentContents document={document} />}
            downloadAction={<DownloadDocumentButton document={document} />}
            removeAction={<DeleteDocumentButton document={document} />}
          />
        </DocumentRow>
      ))}
    </ul>
  );
}
