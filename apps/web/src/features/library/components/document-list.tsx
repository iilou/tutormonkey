"use client";

import Link from "next/link";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatDate, formatFileSize } from "@/utils/format";
import { readingPositionLabel } from "@/utils/locations";

import { useDocuments } from "../api/get-documents";
import { CheckUploadButton } from "./check-upload-button";
import { DeleteDocumentButton } from "./delete-document-button";
import { FileTypeBadge } from "./file-type-badge";
import { IndexStatus } from "./index-status";

const uploadStatusStyles = {
  available: { label: "Available", className: "bg-accent text-accent-foreground" },
  pending: { label: "Pending", className: "bg-muted text-muted-foreground" },
  failed: { label: "Failed", className: "bg-destructive-surface text-destructive" },
};

const titleOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const columns = "@2xl:grid-cols-[minmax(0,5fr)_minmax(0,2.75fr)_minmax(5.25rem,1fr)_minmax(7.5rem,1.35fr)]";

type SortOrder = "newest" | "oldest" | "title";
type FileTypeFilter = "all" | "pdf" | "text";

export function DocumentList() {
  const documentsQuery = useDocuments();
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [fileType, setFileType] = useState<FileTypeFilter>("all");

  if (documentsQuery.isPending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading library…
      </p>
    );
  }

  if (documentsQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Couldn’t load your library.</AlertDescription>
        <button type="button" className="button button-secondary mt-2" onClick={() => documentsQuery.refetch()}>
          Try again
        </button>
      </Alert>
    );
  }

  const allDocuments = documentsQuery.data;
  const visibleDocuments = filterAndSort(allDocuments, search, fileType, sortOrder);

  return (
    <div className="@container space-y-6">
      <div className="grid gap-3 @sm:grid-cols-2 @2xl:grid-cols-[minmax(0,1fr)_10.5rem_9.5rem] @2xl:gap-4">
        <input
          type="search"
          aria-label="Search documents"
          placeholder="Search documents"
          className="field min-h-11 min-w-0 px-3 placeholder:text-muted-foreground @sm:col-span-2 @2xl:col-span-1"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="Sort documents"
          className="field min-h-11 min-w-0 px-3"
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value as SortOrder)}
        >
          <option value="newest">Newest uploaded</option>
          <option value="oldest">Oldest uploaded</option>
          <option value="title">Name A–Z</option>
        </select>
        <select
          aria-label="File type"
          className="field min-h-11 min-w-0 px-3"
          value={fileType}
          onChange={(event) => setFileType(event.target.value as FileTypeFilter)}
        >
          <option value="all">All files</option>
          <option value="pdf">PDF</option>
          <option value="text">Text</option>
        </select>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {visibleDocuments.length} {visibleDocuments.length === 1 ? "document" : "documents"}
      </p>
      {visibleDocuments.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          {allDocuments.length > 0 ? "No matching documents." : "No documents yet."}
        </p>
      ) : (
        <div className="rounded-xl border bg-card">
          <div
            aria-hidden="true"
            className={cn(
              "hidden min-h-12 items-center gap-4 rounded-t-xl border-b bg-muted px-4 text-xs font-medium text-muted-foreground @2xl:grid",
              columns,
            )}
          >
            <span>Name</span>
            <span>Reading position</span>
            <span>Status</span>
          </div>
          <ul role="list" aria-label="Documents" className="divide-y">
            {visibleDocuments.map((document) => (
              <DocumentRow key={document.id} document={document} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function DocumentRow({ document }: { document: DocumentMetadata }) {
  const status = uploadStatusStyles[document.upload_status];
  const isAvailable = document.upload_status === "available";

  return (
    <li className={cn("grid min-h-22 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 @2xl:gap-4", columns)}>
      <div className="col-span-2 flex min-w-0 items-center gap-3 @2xl:col-span-1 @2xl:gap-4">
        <FileTypeBadge type={document.file_type} />
        <div className="min-w-0 space-y-1">
          {isAvailable ? (
            <Link
              href={paths.document.getHref(document.id)}
              prefetch={false}
              className="font-serif wrap-anywhere text-base font-medium hover:underline"
            >
              {document.title}
            </Link>
          ) : (
            <p className="font-serif wrap-anywhere text-base font-medium">{document.title}</p>
          )}
          <p className="text-xs text-muted-foreground">
            {formatFileSize(document.file_size)}
            {" · "}
            <time dateTime={document.created_at}>{formatDate(document.created_at)}</time>
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{readingPositionLabel(document.reading_position)}</p>
      <div className="grid justify-items-start gap-1.5">
        <span className={cn("w-fit rounded-full px-2.5 py-1 text-xs font-medium", status.className)}>
          {status.label}
        </span>
        <IndexStatus document={document} />
      </div>
      <div className="col-span-2 grid justify-items-start gap-2 wrap-anywhere @2xl:col-span-1 @2xl:justify-items-end">
        {document.upload_status === "pending" && <CheckUploadButton documentId={document.id} />}
        <DeleteDocumentButton documentId={document.id} title={document.title} />
      </div>
    </li>
  );
}

function filterAndSort(
  documents: DocumentMetadata[],
  search: string,
  fileType: FileTypeFilter,
  sortOrder: SortOrder,
) {
  const query = search.trim().toLocaleLowerCase("en");
  const matching = documents.filter((document) => {
    const matchesSearch = document.title.toLocaleLowerCase("en").includes(query);
    const matchesType = fileType === "all" || document.file_type === fileType;
    return matchesSearch && matchesType;
  });

  return matching.sort((a, b) => {
    if (sortOrder === "title") {
      return titleOrder.compare(a.title, b.title);
    }
    const newerFirst = Date.parse(b.created_at) - Date.parse(a.created_at);
    return sortOrder === "newest" ? newerFirst : -newerFirst;
  });
}
