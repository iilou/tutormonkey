import { useState } from "react";

import type { ReaderPassage } from "@/types/api";
import { locationLabel } from "@/utils/locations";
import { Icon } from "@/components/ui/icon";

export function ChatContextPreview({ selections, currentPassage, onRemove }: {
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  onRemove: (passage: ReaderPassage) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section aria-labelledby="chat-context-heading" className="min-w-0 text-xs">
      <h2 id="chat-context-heading" className="sr-only">Context preview</h2>
      {selections.length > 0 ? (
        <ul className="max-h-32 space-y-2 overflow-auto">
          {selections.map((passage, index) => (
            <li key={`${locationLabel(passage)}:${passage.text}`} className="min-w-0 rounded-md bg-muted p-2">
              <div className="flex items-start justify-between gap-2">
                <details className="min-w-0 flex-1">
                  <summary className="w-fit max-w-full cursor-pointer rounded bg-accent px-1.5 py-1 text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
                    <span className="inline-flex items-center gap-1.5 align-middle">
                      <Icon name="context-file" />
                      {locationLabel(passage)}
                    </span>
                  </summary>
                  <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{passage.text}</p>
                </details>
                <button
                  type="button"
                  className="button min-h-7 px-1.5 text-xs text-muted-foreground hover:bg-accent"
                  aria-label={`Remove selection ${index + 1} from ${locationLabel(passage)}`}
                  onClick={() => onRemove(passage)}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : currentPassage ? (
        <div>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="chat-context-excerpt"
            onClick={() => setExpanded(!expanded)}
            className="button min-h-7 max-w-full bg-accent px-2 text-left text-xs text-accent-foreground hover:border-input"
          >
            <Icon name="context-file" />
            {currentPassage.kind === "pdf" ? "Current page" : "Current excerpt"} · {locationLabel(currentPassage)}
          </button>
          <p id="chat-context-excerpt" hidden={!expanded}
            className="mt-2 max-h-28 overflow-auto rounded-md bg-muted p-2 wrap-anywhere whitespace-pre-wrap">
            {currentPassage.text}
          </p>
        </div>
      ) : (
        <p className="text-muted-foreground">No reader text available for preview.</p>
      )}
    </section>
  );
}
