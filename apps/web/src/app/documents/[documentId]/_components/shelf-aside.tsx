import type { ReactNode, Ref } from "react";

import { PanelResizeHandle } from "./panel-resize-handle";
import { SHELF_ASIDE_STYLES } from "./panel-styles";
import type { useShelfPanel } from "./use-shelf-panel";

export const SHELF_ID = "reader-shelf";

type ShelfState = Omit<ReturnType<typeof useShelfPanel>, "panelRef" | "toggleRef">;

type ShelfAsideProps = {
  panelRef: Ref<HTMLElement>;
  shelf: ShelfState;
  children: ReactNode;
};

export function ShelfAside({ panelRef, shelf, children }: ShelfAsideProps) {
  return (
    <aside
      ref={panelRef}
      id={SHELF_ID}
      aria-label="Shelf"
      hidden={!shelf.isOpen}
      tabIndex={-1}
      onKeyDown={shelf.closeOnEscape}
      className={SHELF_ASIDE_STYLES}
    >
      <PanelResizeHandle
        controls={SHELF_ID}
        label="Resize shelf"
        edge="right"
        width={shelf.width}
        min={shelf.minWidth}
        max={shelf.maxWidth}
        onResize={shelf.resize}
      />
      {shelf.isOpen && children}
    </aside>
  );
}
