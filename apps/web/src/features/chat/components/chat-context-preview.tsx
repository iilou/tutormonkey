import { FileText, TextQuote } from "lucide-react";

import type { ReaderPassage } from "@/types/api";
import { locationLabel } from "@/utils/locations";

import { ContextPill } from "./context-pill";

export function ChatContextPreview({
  selections,
  currentPassage,
  isPageIncluded,
  onRemove,
  onTogglePage,
}: {
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  isPageIncluded: boolean;
  onRemove: (passage: ReaderPassage) => void;
  onTogglePage: () => void;
}) {
  const isEmpty = selections.length === 0 && !currentPassage;

  return (
    <section aria-labelledby="chat-context-heading" className="min-w-0">
      <h2 id="chat-context-heading" className="sr-only">Context preview</h2>
      {isEmpty && <p className="text-xs text-fg-muted">No reader text available for preview.</p>}
      {!isEmpty && (
        <ul className="flex gap-1.5 overflow-x-auto p-px [scrollbar-width:thin]">
          {currentPassage && (
            <li className="shrink-0">
              <PagePill passage={currentPassage} isIncluded={isPageIncluded} onToggle={onTogglePage} />
            </li>
          )}
          {selections.map((passage, index) => (
            <li key={`${locationLabel(passage)}:${passage.text}`} className="shrink-0">
              <ContextPill
                label={selectionLabel(passage)}
                icon={<TextQuote />}
                text={passage.text}
                isIncluded
                actionLabel={`Remove selection ${index + 1} from ${locationLabel(passage)}`}
                onAction={() => onRemove(passage)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PagePill({ passage, isIncluded, onToggle }: {
  passage: ReaderPassage;
  isIncluded: boolean;
  onToggle: () => void;
}) {
  let passageKind = "Current excerpt";
  if (passage.kind === "pdf") {
    passageKind = "Current page";
  }
  let actionLabel = `Remove ${passageKind.toLowerCase()} from context`;
  if (!isIncluded) {
    actionLabel = `Add ${passageKind.toLowerCase()} to context`;
  }

  return (
    <ContextPill
      label={passageKind}
      icon={<FileText />}
      text={null}
      isIncluded={isIncluded}
      actionLabel={actionLabel}
      onAction={onToggle}
    />
  );
}

function selectionLabel(passage: ReaderPassage) {
  if (passage.kind === "pdf") {
    return `P${passage.page}`;
  }
  return locationLabel(passage);
}
