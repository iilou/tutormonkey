"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import { CheckUploadButton } from "@/features/library/check-upload-button";
import { DeleteDocumentButton } from "@/features/library/delete-document-button";
import { IndexStatus } from "@/features/library/document-index-status";
import { FileTypeBadge } from "@/features/library/file-type-badge";
import { isIndexing, latestIndexStatus } from "@/features/library/index-status";
import type { DocumentIndexStatus, DocumentMetadata, PendingDeletion } from "@/features/library/types";
import { useIndexPolling } from "@/features/library/use-index-polling";
import { readingPositionLabel } from "@/lib/document-location";
import { cn } from "@/lib/utils";

const statusStyle = {
  available: { label: "Available", className: "bg-accent text-accent-foreground" },
  pending: { label: "Pending", className: "bg-muted text-muted-foreground" },
  failed: { label: "Failed", className: "bg-destructive-surface text-destructive" },
  deleting: { label: "Deletion pending", className: "bg-muted text-muted-foreground" },
};

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const titleOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const columns = "@2xl:grid-cols-[minmax(0,5fr)_minmax(0,2.75fr)_minmax(5.25rem,1fr)_minmax(7.5rem,1.35fr)]";

function formatSize(bytes: number) {
  if (bytes >= 1024 ** 2) return `${number.format(bytes / 1024 ** 2)} MB`;
  if (bytes >= 1024) return `${number.format(bytes / 1024)} KB`;
  return `${number.format(bytes)} B`;
}

function DocumentRow({ item, onRetry }: {
  item: DocumentMetadata | PendingDeletion;
  onRetry: (id: string, state: DocumentIndexStatus) => void;
}) {
  const document = "file_type" in item ? item : null;
  const status = statusStyle[document?.upload_status ?? "deleting"];

  return (
    <li className={cn("grid min-h-22 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 @2xl:gap-4", columns)}>
      <div className="col-span-2 flex min-w-0 items-center gap-3 @2xl:col-span-1 @2xl:gap-4">
        {document && <FileTypeBadge type={document.file_type} />}
        <div className="min-w-0 space-y-1">
          {document?.upload_status === "available" ? (
            <Link
              href={`/dashboard/documents/${item.id}`}
              prefetch={false}
              className="font-serif wrap-anywhere text-base font-medium hover:underline"
            >
              {item.title}
            </Link>
          ) : <p className="font-serif wrap-anywhere text-base font-medium">{item.title}</p>}
          {document && (
            <p className="text-xs text-muted-foreground">
              {formatSize(document.file_size)}{" · "}
              <time dateTime={document.created_at}>{date.format(new Date(document.created_at))}</time>
            </p>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {document && readingPositionLabel(document.reading_position)}
      </p>
      <div className="grid justify-items-start gap-1.5">
        <span className={cn("w-fit rounded-full px-2.5 py-1 text-xs font-medium", status.className)}>
          {status.label}
        </span>
        {document?.indexing && (
          <IndexStatus documentId={item.id} state={document.indexing} onRetry={(state) => onRetry(item.id, state)} />
        )}
      </div>
      <div className="col-span-2 grid justify-items-start gap-2 wrap-anywhere @2xl:col-span-1 @2xl:justify-items-end">
        {document?.upload_status === "pending" && <CheckUploadButton documentId={item.id} />}
        <DeleteDocumentButton documentId={item.id} title={item.title} retry={!document} />
      </div>
    </li>
  );
}

export function DocumentList({ documents, deletions }: {
  documents: DocumentMetadata[];
  deletions: PendingDeletion[];
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [fileType, setFileType] = useState("all");
  const [indexStates, setIndexStates] = useState<Record<string, DocumentIndexStatus>>({});
  const pollUpdates = useCallback((updates: DocumentMetadata[]) => {
    setIndexStates((current) => Object.fromEntries(updates.flatMap(({ id, indexing }) =>
      indexing ? [[id, latestIndexStatus(current[id], indexing)]] : []
    )));
  }, []);
  function updateAfterRetry(id: string, state: DocumentIndexStatus) {
    setIndexStates((current) => ({ ...current, [id]: latestIndexStatus(current[id], state) }));
  }
  const query = search.trim().toLocaleLowerCase("en");
  const matches = ({ title }: DocumentMetadata | PendingDeletion) => title.toLocaleLowerCase("en").includes(query);
  const deleting = new Set(deletions.map(({ id }) => id));
  const liveDocuments = documents.filter(({ id }) => !deleting.has(id)).map((document) => ({
    ...document,
    indexing: document.upload_status === "available" && indexStates[document.id]
      ? latestIndexStatus(document.indexing, indexStates[document.id])
      : document.indexing,
  }));
  useIndexPolling("/api/documents", liveDocuments.some(({ indexing }) => isIndexing(indexing)), pollUpdates);
  const visibleDocuments = liveDocuments.filter((document) =>
    matches(document) && (fileType === "all" || document.file_type === fileType));
  visibleDocuments.sort((a, b) => {
    if (sort === "title") return titleOrder.compare(a.title, b.title);
    const difference = Date.parse(a.created_at) - Date.parse(b.created_at);
    return sort === "oldest" ? difference : -difference;
  });
  const items = [...visibleDocuments, ...(fileType === "all" ? deletions.filter(matches) : [])];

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
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="newest">Newest uploaded</option>
          <option value="oldest">Oldest uploaded</option>
          <option value="title">Name A–Z</option>
        </select>
        <select
          aria-label="File type"
          className="field min-h-11 min-w-0 px-3"
          value={fileType}
          onChange={(event) => setFileType(event.target.value)}
        >
          <option value="all">All files</option>
          <option value="pdf">PDF</option>
          <option value="text">Text</option>
        </select>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {items.length} {items.length === 1 ? "document" : "documents"}
      </p>
      {items.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          {documents.length || deletions.length ? "No matching documents." : "No documents yet."}
        </p>
      ) : (
        <div className="rounded-xl border bg-card">
          <div aria-hidden="true" className={cn("hidden min-h-12 items-center gap-4 rounded-t-xl border-b bg-muted px-4 text-xs font-medium text-muted-foreground @2xl:grid", columns)}>
            <span>Name</span>
            <span>Reading position</span>
            <span>Status</span>
          </div>
          <ul role="list" aria-label="Documents" className="divide-y">
            {items.map((item) => <DocumentRow key={item.id} item={item} onRetry={updateAfterRetry} />)}
          </ul>
        </div>
      )}
    </div>
  );
}
