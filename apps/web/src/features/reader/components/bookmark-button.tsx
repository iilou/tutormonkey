import { Bookmark } from "lucide-react";
import type { RefObject } from "react";

import { IconButton } from "@/components/ui/button";
import { cn } from "@/utils/cn";

import { useDeleteBookmark } from "../api/delete-bookmark";
import { useBookmark } from "../api/get-bookmark";
import { useSaveBookmark } from "../api/save-bookmark";
import { useDocumentId } from "../hooks/use-document-id";
import type { PageSpot } from "../utils/page-spot";
import { FloatingButton } from "./floating-button";

type BookmarkButtonProps = {
  unit: "page" | "slide";
  page: number;
  spot: RefObject<PageSpot>;
  isFloating: boolean;
};

export function BookmarkButton({ unit, page, spot, isFloating }: BookmarkButtonProps) {
  const documentId = useDocumentId();
  const { data: bookmark } = useBookmark(documentId);
  const saveBookmark = useSaveBookmark();
  const deleteBookmark = useDeleteBookmark();
  const isOnThisPage = bookmark?.page === page;
  const isBusy = saveBookmark.isPending || deleteBookmark.isPending;

  function toggle() {
    if (isBusy) {
      return;
    }
    if (isOnThisPage) {
      deleteBookmark.mutate(documentId);
      return;
    }
    const pageOffset = Math.min(1, Math.max(-1, spot.current.offset));
    saveBookmark.mutate({ documentId, bookmark: { page, page_offset: pageOffset } });
  }

  let label = `Bookmark this ${unit}`;
  if (isOnThisPage) {
    label = "Remove bookmark";
  } else if (bookmark) {
    label = `Move bookmark to this ${unit}`;
  }

  const button = {
    label,
    "aria-pressed": isOnThisPage,
    disabled: bookmark === undefined,
    onClick: toggle,
    children: <Bookmark className={cn(isOnThisPage && "fill-current text-fg")} />,
  };
  if (isFloating) {
    return <FloatingButton {...button} />;
  }
  return <IconButton size="sm" {...button} />;
}
