import { useState } from "react";

import { readerLocationLabel, type ReaderPassage } from "@/features/reader/reader-context";
import { ReaderIcon } from "@/features/reader/reader-icon";

export function ChatContextPreview({ selections, current, onRemove }: {
  selections: ReaderPassage[];
  current: ReaderPassage | null;
  onRemove: (passage: ReaderPassage) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section aria-labelledby="chat-context-heading" className="min-w-0 text-xs">
      <h2 id="chat-context-heading" className="sr-only">Context preview</h2>
      {selections.length > 0 ? (
        <ul className="max-h-32 space-y-2 overflow-auto">
          {selections.map((passage, index) => (
            <li key={`${readerLocationLabel(passage)}:${passage.text}`} className="min-w-0 rounded-md bg-muted p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-accent px-1.5 py-1 text-accent-foreground">
                  <ReaderIcon name="context-file" />
                  {readerLocationLabel(passage)}
                </span>
                <button
                  type="button"
                  className="button min-h-7 px-1.5 text-xs text-muted-foreground hover:bg-accent"
                  aria-label={`Remove selection ${index + 1} from ${readerLocationLabel(passage)}`}
                  onClick={() => onRemove(passage)}
                >
                  Remove
                </button>
              </div>
              <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{passage.text}</p>
            </li>
          ))}
        </ul>
      ) : current ? (
        <div>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="chat-context-excerpt"
            onClick={() => setExpanded(!expanded)}
            className="button min-h-7 max-w-full bg-accent px-2 text-left text-xs text-accent-foreground hover:border-input"
          >
            <ReaderIcon name="context-file" />
            {current.kind === "pdf" ? "Current page" : "Current excerpt"} · {readerLocationLabel(current)}
          </button>
          <p id="chat-context-excerpt" hidden={!expanded}
            className="mt-2 max-h-28 overflow-auto rounded-md bg-muted p-2 wrap-anywhere whitespace-pre-wrap">
            {current.text}
          </p>
        </div>
      ) : (
        <p className="text-muted-foreground">No reader text available for preview.</p>
      )}
    </section>
  );
}
