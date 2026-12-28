"use client";

import { type CSSProperties, useState, useSyncExternalStore } from "react";

import { isSmallScreen } from "./is-small-screen";
import { CHAT_ASIDE_STYLES, SHELF_ASIDE_STYLES } from "./panel-styles";
import { ReaderHeader } from "./reader-header";
import { ShelfPanel } from "./shelf-panel";
import { readStoredShelfOpen, rememberedShelfWidth, storeShelfOpen } from "./use-shelf-panel";
import { readStoredChatOpen, rememberedChatWidth } from "./use-side-panel";

export function WorkspaceLoading({ documentId }: { documentId: string }) {
  const isShelfStoredOpen = useSyncExternalStore(subscribeToNothing, readShelfOpen, readClosedOnServer);
  const isChatOpen = useSyncExternalStore(subscribeToNothing, readChatOpen, readClosedOnServer);
  const [isShelfDismissed, setIsShelfDismissed] = useState(false);
  const isShelfOpen = isShelfStoredOpen && !isShelfDismissed;
  const panelWidths = {
    "--reader-panel-width": `${rememberedChatWidth()}px`,
    "--reader-shelf-width": `${rememberedShelfWidth()}px`,
  } as CSSProperties;

  function closeShelf() {
    storeShelfOpen(false);
    setIsShelfDismissed(true);
  }

  return (
    <div className="fills-visible-area flex flex-col overflow-clip">
      <ReaderHeader title="Document" />
      <main id="main-content" tabIndex={-1} style={panelWidths} className="relative flex min-h-0 flex-1">
        {isShelfOpen && (
          <aside aria-label="Shelf" className={SHELF_ASIDE_STYLES}>
            <ShelfPanel
              documentId={documentId}
              fileType={null}
              currentPage={1}
              onGoToPage={ignorePage}
              onClose={closeShelf}
            />
          </aside>
        )}
        <div className="min-w-0 flex-1 bg-canvas px-4 py-6 text-sm text-fg-muted">
          <p role="status">Loading document…</p>
        </div>
        {isChatOpen && <aside aria-label="Document chat" className={CHAT_ASIDE_STYLES} />}
      </main>
    </div>
  );
}

function ignorePage() {}

function subscribeToNothing() {
  return () => {};
}

function readShelfOpen() {
  return readStoredShelfOpen() && !isSmallScreen();
}

function readChatOpen() {
  return readStoredChatOpen() && !isSmallScreen();
}

function readClosedOnServer() {
  return false;
}
