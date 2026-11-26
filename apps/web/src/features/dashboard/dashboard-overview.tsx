import Link from "next/link";
import { Suspense } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { RetryButton } from "@/components/ui/retry-button";
import { fetchDocuments } from "@/features/library/api";
import { FileTypeBadge } from "@/features/library/file-type-badge";
import { readingPositionLabel } from "@/features/library/reading-position-label";
import type { DocumentMetadata } from "@/features/library/types";
import { RecentAnnotations } from "./recent-annotations";

export async function DashboardOverview({ accessToken }: { accessToken: string }) {
  let documents: DocumentMetadata[];
  try {
    documents = await fetchDocuments(accessToken);
  } catch {
    return (
      <Alert variant="destructive">
        <AlertDescription>Couldn’t load your reading space.</AlertDescription>
        <RetryButton />
      </Alert>
    );
  }

  const recent = documents
    .filter((document) => document.upload_status === "available" && document.reading_position !== null)
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .slice(0, 3);
  const resume = recent[0];
  const pending = documents.filter((document) => document.upload_status === "pending").length;
  const failed = documents.filter((document) => document.upload_status === "failed").length;

  return (
    <div className="space-y-8 lg:space-y-10">
      <section aria-labelledby="continue-reading" className="space-y-4 rounded-xl border bg-muted p-5 sm:p-6 lg:pb-8">
        <h2 id="continue-reading" className="font-sans text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Continue reading
        </h2>
        {resume ? (
          <div className="flex flex-wrap items-center gap-4 sm:items-start sm:gap-6">
            <FileTypeBadge type={resume.file_type} className="sm:h-36 sm:w-28" />
            <div className="min-w-40 flex-1 space-y-2 sm:pt-1">
              <h3 className="wrap-anywhere text-xl font-semibold sm:text-[1.75rem]">{resume.title}</h3>
              <p className="text-sm text-muted-foreground">{readingPositionLabel(resume.reading_position)}</p>
            </div>
            <Link
              href={`/dashboard/documents/${resume.id}`}
              prefetch={false}
              className="button button-primary min-h-11 w-full sm:ml-auto sm:w-auto sm:px-5 lg:mb-4 lg:min-w-51 lg:self-end"
            >
              Resume reading
            </Link>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Open a document from your library to start reading.</p>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.37fr)_minmax(0,1fr)] lg:gap-7">
        <section aria-labelledby="recent-reading-progress" className="min-w-0 space-y-3">
          <h2 id="recent-reading-progress" className="text-2xl font-semibold">Recent reading progress</h2>
          {recent.length > 0 ? (
            <ul role="list" className="divide-y rounded-xl border bg-card">
              {recent.map((document) => (
                <li key={document.id}>
                  <Link
                    href={`/dashboard/documents/${document.id}`}
                    prefetch={false}
                    className="group flex min-h-20 items-center gap-4 rounded-lg px-4 py-3 hover:bg-muted"
                  >
                    <FileTypeBadge type={document.file_type} className="size-10" />
                    <span className="min-w-0 space-y-1">
                      <span className="block font-serif wrap-anywhere font-medium group-hover:underline">{document.title}</span>
                      <span className="block text-sm text-muted-foreground">{readingPositionLabel(document.reading_position)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No saved reading progress yet.</p>
          )}
        </section>

        <section aria-labelledby="recent-annotations" className="min-w-0 space-y-3">
          <h2 id="recent-annotations" className="text-2xl font-semibold">Recent annotations</h2>
          {resume ? (
            <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading annotations…</p>}>
              <RecentAnnotations document={resume} accessToken={accessToken} />
            </Suspense>
          ) : (
            <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
              Annotations from your resume document will appear here once you have saved reading progress.
            </p>
          )}
        </section>
      </div>

      <section aria-labelledby="library-summary" className="flex min-h-27 flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted px-5 py-4 sm:px-6">
        <div className="space-y-1">
          <h2 id="library-summary" className="text-xl font-semibold">Library</h2>
          <p className="text-sm text-muted-foreground">
            {documents.length} {documents.length === 1 ? "document" : "documents"}
            {pending > 0 && ` · ${pending} pending upload${pending === 1 ? "" : "s"}`}
            {failed > 0 && ` · ${failed} failed upload${failed === 1 ? "" : "s"}`}
          </p>
        </div>
        <Link href="/library" prefetch={false} className="button button-secondary">Open library</Link>
      </section>
    </div>
  );
}
