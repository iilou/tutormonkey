import Link from "next/link";

import { CheckUploadButton } from "@/features/library/check-upload-button";
import type { DocumentMetadata } from "@/features/library/types";

const uploadStatus = { available: "Available", pending: "Pending", failed: "Failed" };
const formatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function DocumentList({ documents }: { documents: DocumentMetadata[] }) {
  if (documents.length === 0) {
    return <p className="text-muted-foreground">No documents yet.</p>;
  }
  return (
    <ul className="divide-y rounded-md border">
      {documents.map((document) => (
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
          {document.upload_status === "pending" && <CheckUploadButton documentId={document.id} />}
        </li>
      ))}
    </ul>
  );
}

