import type { MouseEvent } from "react";

import { paths } from "@/config/paths";
import type { DocumentLocation } from "@/types/api";
import { parseSourceLocation } from "@/utils/locations";

export function findClickedLink(event: MouseEvent<HTMLElement>): HTMLAnchorElement | null {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  const isPlainClick = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  if (!link || !isPlainClick || link.origin !== window.location.origin) {
    return null;
  }
  return link;
}

export function readPageInDocument(link: HTMLAnchorElement, documentId: string): DocumentLocation | null {
  if (link.pathname !== paths.document.getHref(documentId)) {
    return null;
  }
  return parseSourceLocation(Object.fromEntries(new URLSearchParams(link.search)));
}
