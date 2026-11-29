"use client";

import Link from "next/link";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Cell, Grid } from "@/components/ui/cell";
import { fieldStyles, Input } from "@/components/ui/input";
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

const uploadStatusLabels = {
  available: null,
  pending: "Upload pending",
  failed: "Upload failed",
};

const titleOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });

type SortOrder = "newest" | "oldest" | "title";
type FileTypeFilter = "all" | "pdf" | "text";

export function DocumentList() {
  const documentsQuery = useDocuments();
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [fileType, setFileType] = useState<FileTypeFilter>("all");

  if (documentsQuery.isPending) {
    return (
      <p role="status" className="text-fg-muted">
        Loading library…
      </p>
    );
  }

  if (documentsQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Couldn’t load your library.</AlertDescription>
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => documentsQuery.refetch()}>
          Try again
        </Button>
      </Alert>
    );
  }

  const allDocuments = documentsQuery.data;
  const visibleDocuments = filterAndSort(allDocuments, search, fileType, sortOrder);
  let countLabel = `${visibleDocuments.length} documents`;
  if (visibleDocuments.length === 1) {
    countLabel = "1 document";
  }
  let emptyLabel = "No documents yet.";
  if (allDocuments.length > 0) {
    emptyLabel = "No matching documents.";
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Search documents"
          placeholder="Search documents"
          className="min-w-48 flex-1"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="Sort documents"
          className={cn(fieldStyles, "w-auto pr-8")}
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value as SortOrder)}
        >
          <option value="newest">Newest uploaded</option>
          <option value="oldest">Oldest uploaded</option>
          <option value="title">Name A–Z</option>
        </select>
        <select
          aria-label="File type"
          className={cn(fieldStyles, "w-auto pr-8")}
          value={fileType}
          onChange={(event) => setFileType(event.target.value as FileTypeFilter)}
        >
          <option value="all">All files</option>
          <option value="pdf">PDF</option>
          <option value="text">Text</option>
        </select>
      </div>
      <p role="status" className="font-mono text-xs text-fg-muted tabular-nums">
        {countLabel}
      </p>
      {visibleDocuments.length === 0 && <p className="border-t border-line pt-4 text-fg-muted">{emptyLabel}</p>}
      {visibleDocuments.length > 0 && (
        <Grid role="list" aria-label="Documents" className="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3">
          {visibleDocuments.map((document) => (
            <DocumentCell key={document.id} document={document} />
          ))}
        </Grid>
      )}
    </div>
  );
}

function DocumentCell({ document }: { document: DocumentMetadata }) {
  const isAvailable = document.upload_status === "available";
  const uploadStatus = uploadStatusLabels[document.upload_status];

  return (
    <Cell role="listitem" interactive={isAvailable} className="relative gap-3">
      <div className="flex items-center justify-between gap-2">
        <FileTypeBadge type={document.file_type} />
        <div className="relative z-10 -my-1 -mr-2">
          <DeleteDocumentButton documentId={document.id} title={document.title} />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        {isAvailable && (
          <Link
            href={paths.document.getHref(document.id)}
            prefetch={false}
            className="font-medium wrap-anywhere text-fg after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-fg-muted"
          >
            {document.title}
          </Link>
        )}
        {!isAvailable && <p className="font-medium wrap-anywhere text-fg">{document.title}</p>}
        <p className="font-mono text-xs text-fg-muted tabular-nums">
          {formatFileSize(document.file_size)}
          {" · "}
          <time dateTime={document.created_at}>{formatDate(document.created_at)}</time>
        </p>
      </div>
      <div className="mt-auto flex flex-wrap items-end justify-between gap-x-3 gap-y-1 border-t border-line-faint pt-3">
        <p className="text-fg-secondary">{readingPositionLabel(document.reading_position)}</p>
        <div className="relative z-10 text-right">
          {uploadStatus && <p className="text-xs text-danger">{uploadStatus}</p>}
          <IndexStatus document={document} />
        </div>
      </div>
      {document.upload_status === "pending" && (
        <div className="relative z-10">
          <CheckUploadButton documentId={document.id} />
        </div>
      )}
    </Cell>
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
    if (sortOrder === "newest") {
      return newerFirst;
    }
    return -newerFirst;
  });
}
