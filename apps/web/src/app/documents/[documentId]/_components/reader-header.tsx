import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeSelect } from "@/components/layouts/theme-select";
import { Icon } from "@/components/ui/icon";
import { paths } from "@/config/paths";
import type { FileType } from "@/types/api";

export function ReaderHeader({ title, fileType, children }: {
  title: string;
  fileType?: FileType;
  children?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-secondary px-2.5 sm:gap-4 sm:px-4">
      <Link
        href={paths.library.getHref()} prefetch={false} aria-label="Back to library" title="Back to library"
        className="button w-9 shrink-0 px-0 hover:bg-accent sm:w-auto sm:px-2"
      >
        <Icon name="back" />
        <span className="hidden sm:inline">Library</span>
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2 border-s ps-2 sm:gap-3 sm:ps-4">
        {fileType && <span className="hidden sm:block"><Icon name="file" /></span>}
        <h1 className="truncate text-base font-semibold sm:text-xl" title={title}>{title}</h1>
        {fileType && (
          <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
            {fileType === "pdf" ? "PDF" : "Text"}
          </span>
        )}
      </div>
      <ThemeSelect compact />
      {children}
    </header>
  );
}
