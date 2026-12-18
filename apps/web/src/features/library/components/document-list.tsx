"use client";

import { Pencil, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, IconButton } from "@/components/ui/button";
import { Cell, Grid } from "@/components/ui/cell";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";
import { formatDate } from "@/utils/format";

import { useDocuments } from "../api/get-documents";
import { CheckUploadButton } from "./check-upload-button";
import { DeleteDocumentButton } from "./delete-document-button";
import { DocumentTitle } from "./document-title";
import { IndexStatus } from "./index-status";

const uploadStatusLabels = {
  available: null,
  pending: "Upload pending",
  failed: "Upload failed",
};

const toolbarSelectStyles = "rounded-full bg-transparent px-4";

const nameOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });

const sortOptions = [
  { value: "newest", label: "Newest uploaded" },
  { value: "oldest", label: "Oldest uploaded" },
  { value: "name", label: "Name A–Z" },
] as const;

const fileTypeOptions = [
  { value: "all", label: "All files" },
  { value: "pdf", label: "PDF" },
  { value: "text", label: "Text" },
  { value: "slides", label: "Slides" },
] as const;

type SortOrder = (typeof sortOptions)[number]["value"];
type FileTypeFilter = (typeof fileTypeOptions)[number]["value"];

export function DocumentList() {
  const documentsQuery = useDocuments();
  const searchRef = useRef<HTMLInputElement>(null);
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

  const hasSearch = search !== "";

  function clearSearch() {
    setSearch("");
    searchRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Input
            ref={searchRef}
            type="search"
            aria-label="Search documents"
            placeholder="Search documents"
            className="rounded-full bg-transparent pr-9 pl-4 focus-visible:border-line [&::-webkit-search-cancel-button]:appearance-none"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {hasSearch && (
            <IconButton label="Clear search" size="sm" className="absolute top-0.5 right-0.5" onClick={clearSearch}>
              <X />
            </IconButton>
          )}
        </div>
        <Select
          label="Sort documents"
          options={sortOptions}
          value={sortOrder}
          onChange={setSortOrder}
          className={toolbarSelectStyles}
        />
        <Select
          label="File type"
          options={fileTypeOptions}
          value={fileType}
          onChange={setFileType}
          className={toolbarSelectStyles}
        />
      </div>
      <p role="status" className="text-xs text-fg-muted tabular-nums">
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
  const hasFooterButton = document.upload_status === "pending";
  const titleRef = useRef<HTMLInputElement>(null);
  const [previousName, setPreviousName] = useState<string | null>(null);
  let deletePlacement = "self-start";
  if (hasFooterButton) {
    deletePlacement = "self-end";
  }

  function editTitle() {
    titleRef.current?.focus();
    titleRef.current?.select();
  }

  return (
    <Cell role="listitem" interactive={isAvailable} className="group/cell relative gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        {isAvailable && (
          <Link
            href={paths.document.getHref(document.id)}
            prefetch={false}
            className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-fg-muted"
          >
            <span className="sr-only">{document.display_name}</span>
          </Link>
        )}
        <DocumentTitle
          key={document.display_name}
          document={document}
          inputRef={titleRef}
          previousName={previousName}
          onRenamed={setPreviousName}
        />
        <p className="text-xs text-fg-muted tabular-nums">
          <time dateTime={document.created_at}>{formatDate(document.created_at)}</time>
        </p>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line-faint pt-3">
        <div className="relative z-10 flex min-w-0 flex-col items-start gap-2">
          {uploadStatus && <p className="text-xs text-danger">{uploadStatus}</p>}
          <IndexStatus document={document} />
          {document.upload_status === "pending" && <CheckUploadButton documentId={document.id} />}
        </div>
        <div className={cn("relative z-10 -mr-2 flex items-start gap-1", deletePlacement)}>
          <IconButton label={`Rename ${document.display_name}`} size="sm" onClick={editTitle}>
            <Pencil />
          </IconButton>
          <DeleteDocumentButton documentId={document.id} displayName={document.display_name} />
        </div>
      </div>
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
    const matchesSearch = document.display_name.toLocaleLowerCase("en").includes(query);
    const matchesType = fileType === "all" || document.file_type === fileType;
    return matchesSearch && matchesType;
  });

  return matching.sort((a, b) => {
    if (sortOrder === "name") {
      return nameOrder.compare(a.display_name, b.display_name);
    }
    const newerFirst = Date.parse(b.created_at) - Date.parse(a.created_at);
    if (sortOrder === "newest") {
      return newerFirst;
    }
    return -newerFirst;
  });
}
