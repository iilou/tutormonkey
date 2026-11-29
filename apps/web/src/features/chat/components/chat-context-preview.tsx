import { ChevronDown, FileText, X } from "lucide-react";
import { useState } from "react";

import type { ReaderPassage } from "@/types/api";
import { locationLabel } from "@/utils/locations";

const chipStyles =
  "inline-flex h-6 max-w-full items-center gap-1.5 rounded-chip bg-surface-subtle px-2 text-xs text-fg-secondary";

export function ChatContextPreview({ selections, currentPassage, onRemove }: {
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  onRemove: (passage: ReaderPassage) => void;
}) {
  return (
    <section aria-labelledby="chat-context-heading" className="min-w-0">
      <h2 id="chat-context-heading" className="sr-only">Context preview</h2>
      {selections.length > 0 && <SelectionChips selections={selections} onRemove={onRemove} />}
      {selections.length === 0 && currentPassage && <CurrentPassage passage={currentPassage} />}
      {selections.length === 0 && !currentPassage && (
        <p className="text-xs text-fg-muted">No reader text available for preview.</p>
      )}
    </section>
  );
}

function SelectionChips({ selections, onRemove }: {
  selections: ReaderPassage[];
  onRemove: (passage: ReaderPassage) => void;
}) {
  return (
    <ul className="flex max-h-32 flex-wrap gap-1.5 overflow-auto">
      {selections.map((passage, index) => (
        <li key={`${locationLabel(passage)}:${passage.text}`} className={chipStyles}>
          <details className="min-w-0">
            <summary className="cursor-pointer list-none truncate focus-visible:outline-2 focus-visible:outline-fg-muted">
              {locationLabel(passage)}
            </summary>
            <p className="mt-1 mb-2 wrap-anywhere whitespace-pre-wrap text-fg-muted">{passage.text}</p>
          </details>
          <button
            type="button"
            className="-mr-1 inline-flex size-4 shrink-0 items-center justify-center rounded-chip text-fg-muted hover:text-fg"
            aria-label={`Remove selection ${index + 1} from ${locationLabel(passage)}`}
            onClick={() => onRemove(passage)}
          >
            <X className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function CurrentPassage({ passage }: { passage: ReaderPassage }) {
  const [expanded, setExpanded] = useState(false);
  let passageKind = "Current excerpt";
  if (passage.kind === "pdf") {
    passageKind = "Current page";
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="chat-context-excerpt"
        onClick={() => setExpanded(!expanded)}
        className={`${chipStyles} hover:text-fg`}
      >
        <FileText className="size-3 shrink-0 text-fg-muted" />
        <span className="truncate">
          {passageKind} · {locationLabel(passage)}
        </span>
        <ChevronDown className="size-3 shrink-0 text-fg-muted" />
      </button>
      <p
        id="chat-context-excerpt"
        hidden={!expanded}
        className="mt-2 max-h-28 overflow-auto text-xs wrap-anywhere whitespace-pre-wrap text-fg-muted"
      >
        {passage.text}
      </p>
    </div>
  );
}
