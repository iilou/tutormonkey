import { FileText, TextQuote } from "lucide-react";

import type { FileType, ReaderPassage } from "@/types/api";
import { locationLabel, shortLocationLabel } from "@/utils/locations";

import { ContextPill } from "./context-pill";

const PAGE_LABELS: Record<FileType, string> = {
  pdf: "Current page",
  slides: "Current slide",
  text: "Current excerpt",
};

export function ChatContextPreview({
  selections,
  currentPassage,
  fileType,
  isPageIncluded,
  onRemove,
  onTogglePage,
}: {
  selections: ReaderPassage[];
  currentPassage: ReaderPassage | null;
  fileType: FileType;
  isPageIncluded: boolean;
  onRemove: (passage: ReaderPassage) => void;
  onTogglePage: () => void;
}) {
  return (
    <section aria-labelledby="chat-context-heading" className="min-w-0">
      <h2 id="chat-context-heading" className="sr-only">Context preview</h2>
      <ul className="flex gap-1.5 overflow-x-auto p-px [scrollbar-width:thin]">
        <li className="shrink-0">
          <PagePill
            label={PAGE_LABELS[fileType]}
            text={currentPassage?.text ?? ""}
            isIncluded={isPageIncluded}
            onToggle={onTogglePage}
          />
        </li>
        {selections.map((passage, index) => (
          <li key={`${locationLabel(passage)}:${passage.text}`} className="shrink-0">
            <ContextPill
              label={shortLocationLabel(passage)}
              icon={<TextQuote />}
              text={passage.text}
              isIncluded
              actionLabel={`Remove selection ${index + 1} from ${locationLabel(passage)}`}
              onAction={() => onRemove(passage)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PagePill({ label, text, isIncluded, onToggle }: {
  label: string;
  text: string;
  isIncluded: boolean;
  onToggle: () => void;
}) {
  let actionLabel = `Remove ${label.toLowerCase()} from context`;
  if (!isIncluded) {
    actionLabel = `Add ${label.toLowerCase()} to context`;
  }

  return (
    <ContextPill
      label={label}
      icon={<FileText />}
      text={text}
      isIncluded={isIncluded}
      actionLabel={actionLabel}
      onAction={onToggle}
    />
  );
}
