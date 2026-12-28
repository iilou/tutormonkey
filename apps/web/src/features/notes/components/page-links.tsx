import { X } from "lucide-react";
import Link from "next/link";

import { IconButton } from "@/components/ui/button";
import { Keycap } from "@/components/ui/keycap";
import { paths } from "@/config/paths";
import type { Note } from "@/types/api";
import { coverTitle } from "@/utils/cover-title";
import { locationLabel, pageKeycapLabel } from "@/utils/locations";

import { useUnlinkPage } from "../api/unlink-page";

export function PageLinks({ note }: { note: Note }) {
  const unlinkPage = useUnlinkPage();

  return (
    <ul role="list" aria-label={`Pages linked to ${note.title}`} className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
      {note.page_links.map(({ id, document_id: documentId, display_name: name, location }) => {
        const label = `${coverTitle(name)}, ${locationLabel(location).toLowerCase()}`;
        return (
          <li key={id} className="group/link flex min-w-0 items-center">
            <Link
              href={paths.document.getHref(documentId, location)}
              prefetch={false}
              title={label}
              aria-label={label}
              className="flex min-w-0 items-center gap-1 rounded-chip text-xs text-fg-secondary transition-colors duration-150 ease-out hover:text-fg"
            >
              <span className="max-w-40 truncate">{coverTitle(name)}</span>
              <Keycap>{pageKeycapLabel(location)}</Keycap>
            </Link>
            <IconButton
              label={`Remove link to ${label}`}
              size="inline"
              disabled={unlinkPage.isPending}
              className="opacity-0 group-hover/link:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 [&_svg]:size-3"
              onClick={() => unlinkPage.mutate({ courseId: note.course_id, noteId: note.id, linkId: id })}
            >
              <X />
            </IconButton>
          </li>
        );
      })}
    </ul>
  );
}
