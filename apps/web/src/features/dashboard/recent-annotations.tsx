import { Alert, AlertDescription } from "@/components/ui/alert";
import { RetryButton } from "@/components/ui/retry-button";
import { fetchAnnotations } from "@/features/annotations/api";
import type { Annotation } from "@/features/annotations/types";
import type { DocumentMetadata } from "@/features/library/types";
import { readerLocationLabel } from "@/features/reader/reader-context";

const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export async function RecentAnnotations({ document, accessToken }: {
  document: Pick<DocumentMetadata, "id" | "title">;
  accessToken: string;
}) {
  let annotations: Annotation[];
  try {
    annotations = await fetchAnnotations(document.id, accessToken);
  } catch {
    return (
      <Alert variant="destructive">
        <AlertDescription>Couldn’t load recent annotations.</AlertDescription>
        <RetryButton />
      </Alert>
    );
  }

  return (
    <div className="rounded-xl border bg-card">
      <p className="border-b px-4 py-2.5 text-sm wrap-anywhere text-muted-foreground">From {document.title}</p>
      {annotations.length > 0 ? (
        <ul role="list" className="divide-y">
          {annotations.slice(0, 2).map((annotation) => {
            const [source] = annotation.sources;
            return (
              <li key={annotation.id} className="space-y-2 p-4">
                <p className="line-clamp-3 font-serif text-sm leading-relaxed wrap-anywhere whitespace-pre-line">
                  {annotation.content}
                </p>
                <p className="text-xs text-muted-foreground">
                  <time dateTime={annotation.created_at}>{date.format(new Date(annotation.created_at))}</time>
                  {source && ` · ${readerLocationLabel(source)}`}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">No saved annotations for this document.</p>
      )}
    </div>
  );
}
