"use client";

import { useState } from "react";

import { ChatPanel } from "@/features/chat/chat-panel";
import type { DocumentMetadata } from "@/features/library/types";
import { DocumentReader } from "@/features/reader/document-reader";
import { type ReaderPassage, SELECTION_LENGTH_LIMIT } from "@/features/reader/reader-context";

function samePassage(a: ReaderPassage, b: ReaderPassage) {
  return a.text === b.text && (a.kind === "pdf" && b.kind === "pdf"
    ? a.page === b.page
    : a.kind === "text" && b.kind === "text" && a.start === b.start && a.end === b.end);
}

export function ReaderWorkspace({ document }: { document: DocumentMetadata }) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [selections, setSelections] = useState<ReaderPassage[]>([]);
  const [current, setCurrent] = useState<ReaderPassage | null>(null);

  function capture(passage: ReaderPassage) {
    if (selections.some((item) => samePassage(item, passage))) {
      return "This selection is already in the chat context.";
    }
    const length = selections.reduce((total, item) => total + item.text.length, passage.text.length);
    if (length > SELECTION_LENGTH_LIMIT) {
      return "The chat selection limit is reached. Remove a selection or select a shorter passage.";
    }
    setSelections([...selections, passage]);
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="reader-chat"
        onClick={() => { setHasOpened(true); setOpen(!open); }}
        className="rounded-md border bg-secondary px-3 py-2 text-sm"
      >
        {open ? "Close chat" : "Open chat"}
      </button>
      <div className={open ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]" : ""}>
        <div className="min-w-0">
          <DocumentReader document={document} onCapture={capture} onContextChange={setCurrent} />
        </div>
        <aside id="reader-chat" aria-label="Document chat" hidden={!open} className="min-w-0">
          {hasOpened && (
            <ChatPanel
              documentId={document.id}
              selections={selections}
              current={current}
              onRemove={(passage) => setSelections((list) => list.filter((item) => item !== passage))}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
