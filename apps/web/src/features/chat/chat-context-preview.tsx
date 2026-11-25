import type { ReaderPassage } from "@/features/reader/reader-context";

function location(passage: ReaderPassage) {
  return passage.kind === "pdf" ? `Page ${passage.page}` : `Text offsets ${passage.start}–${passage.end}`;
}

export function ChatContextPreview({ selections, current, onRemove }: {
  selections: ReaderPassage[];
  current: ReaderPassage | null;
  onRemove: (passage: ReaderPassage) => void;
}) {
  return (
    <section aria-labelledby="chat-context-heading" className="space-y-2 border-t pt-3">
      <h2 id="chat-context-heading" className="font-medium">Context preview</h2>
      {selections.length > 0 ? (
        <ul className="max-h-64 space-y-2 overflow-auto">
          {selections.map((passage, index) => (
            <li key={`${location(passage)}:${passage.text}`} className="min-w-0 rounded-md border p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-accent px-1.5 py-0.5 text-xs">{location(passage)}</span>
                <button
                  type="button"
                  className="rounded px-2 py-1 underline"
                  aria-label={`Remove selection ${index + 1} from ${location(passage)}`}
                  onClick={() => onRemove(passage)}
                >
                  Remove
                </button>
              </div>
              <p className="wrap-anywhere whitespace-pre-wrap">{passage.text}</p>
            </li>
          ))}
        </ul>
      ) : current ? (
        <div className="rounded-md border p-2">
          <p className="mb-1 font-medium">
            {current.kind === "pdf" ? "Current page" : "Current excerpt"} · {location(current)}
          </p>
          <p className="max-h-36 overflow-auto wrap-anywhere whitespace-pre-wrap">{current.text}</p>
        </div>
      ) : (
        <p className="text-muted-foreground">No reader text available for preview.</p>
      )}
    </section>
  );
}
