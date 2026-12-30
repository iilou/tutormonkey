import { Bookmark } from "lucide-react";
import { type RefObject, useState } from "react";

import { cn } from "@/utils/cn";

import { useDeleteBookmark } from "../api/delete-bookmark";
import { useBookmark } from "../api/get-bookmark";
import { useSaveBookmark } from "../api/save-bookmark";
import { useDocumentId } from "../hooks/use-document-id";
import type { PageSpot } from "../utils/page-spot";
import { DockButton } from "./dock-button";

const SAVING_SHOWN_MS = 600;

type BookmarkButtonProps = {
  unit: "page" | "slide";
  page: number;
  spot: RefObject<PageSpot>;
};

export function BookmarkButton({ unit, page, spot }: BookmarkButtonProps) {
  const documentId = useDocumentId();
  const { data: bookmark } = useBookmark(documentId);
  const saveBookmark = useSaveBookmark();
  const deleteBookmark = useDeleteBookmark();
  const [isSaving, setIsSaving] = useState(false);
  const isOnThisPage = bookmark?.page === page;
  const isBusy = isSaving || deleteBookmark.isPending;

  async function save() {
    const pageOffset = Math.min(1, Math.max(-1, spot.current.offset));
    const shownLongEnough = new Promise((resolve) => setTimeout(resolve, SAVING_SHOWN_MS));
    setIsSaving(true);
    try {
      await saveBookmark.mutateAsync({ documentId, bookmark: { page, page_offset: pageOffset } });
      await shownLongEnough;
    } catch {
      // The query client already shows the error.
    } finally {
      setIsSaving(false);
    }
  }

  function toggle() {
    if (isBusy) {
      return;
    }
    if (isOnThisPage) {
      deleteBookmark.mutate(documentId);
      return;
    }
    void save();
  }

  let label = `Bookmark this ${unit}`;
  if (isOnThisPage) {
    label = "Remove bookmark";
  } else if (bookmark) {
    label = `Move bookmark to this ${unit}`;
  }

  return (
    <DockButton
      label={label}
      aria-pressed={isOnThisPage}
      aria-busy={isSaving}
      disabled={bookmark === undefined}
      onClick={toggle}
    >
      <SavingRing isSaving={isSaving} />
      <span
        className={cn(
          "grid transition-[filter,opacity,scale] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] *:[grid-area:1/1]",
          isSaving && "scale-75 opacity-55 blur-[3px]",
        )}
      >
        <Bookmark />
        <Bookmark
          className={cn(
            "fill-current transition-[clip-path] duration-500 ease-out-soft [clip-path:inset(100%_0_0_0)]",
            isOnThisPage && !isSaving && "[clip-path:inset(0)]",
          )}
        />
      </span>
    </DockButton>
  );
}

function SavingRing({ isSaving }: { isSaving: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0.5 opacity-0 transition-opacity duration-300",
        isSaving && "animate-spin opacity-100",
      )}
    >
      <svg viewBox="0 0 32 32" className="size-full! -rotate-90 fill-none stroke-current stroke-[1.5]">
        <circle
          cx="16"
          cy="16"
          r="15"
          pathLength="100"
          strokeLinecap="round"
          className={cn(
            "[stroke-dasharray:100] [stroke-dashoffset:100]",
            isSaving && "transition-[stroke-dashoffset] duration-700 ease-out [stroke-dashoffset:20]",
          )}
        />
      </svg>
    </span>
  );
}
