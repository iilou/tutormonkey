import Link from "next/link";

import { CheckUploadButton } from "@/features/library/check-upload-button";
import { DeleteDocumentButton } from "@/features/library/delete-document-button";
import type { DocumentMetadata, PendingDeletion } from "@/features/library/types";

const uploadStatus = { available: "Available", pending: "Pending", failed: "Failed" };
const formatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function DocumentList({ documents, deletions }: {
  documents: DocumentMetadata[];
  deletions: PendingDeletion[];
}) {
  if (documents.length === 0 && deletions.length === 0) {
    return <p className="text-muted-foreground">No documents yet.</p>;
  }
  const deleting = new Set(deletions.map(({ id }) => id));
  return (
    <ul className="divide-y rounded-md border">
      {documents.filter(({ id }) => !deleting.has(id)).map((document) => (
        <li key={document.id} className="space-y-2 px-3 py-3">
          {document.upload_status === "available" ? (
            <Link
              href={`/dashboard/documents/${document.id}`}
              prefetch={false}
              className="wrap-anywhere font-medium underline underline-offset-4"
            >
              {document.title}
            </Link>
          ) : <p className="wrap-anywhere font-medium">{document.title}</p>}
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{document.file_type === "pdf" ? "PDF" : "Text"}</span>
            <span>{uploadStatus[document.upload_status]}</span>
            <time dateTime={document.created_at}>{formatter.format(new Date(document.created_at))}</time>
          </div>
          <div className="flex flex-wrap gap-2">
            {document.upload_status === "pending" && <CheckUploadButton documentId={document.id} />}
            <DeleteDocumentButton documentId={document.id} title={document.title} />
          </div>
        </li>
      ))}
      {deletions.map(({ id, title }) => (
        <li key={id} className="space-y-2 px-3 py-3">
          <p className="wrap-anywhere font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">Deletion pending</p>
          <DeleteDocumentButton documentId={id} title={title} retry />
        </li>
      ))}
    </ul>
  );
}

