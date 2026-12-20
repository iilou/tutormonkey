import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { paths } from "@/config/paths";
import { signOut } from "@/features/auth/actions";
import { CreditRow } from "@/features/credits/components/credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import type { FileType } from "@/types/api";

export function ReaderHeader({ title, fileType, status, children }: {
  title: string;
  fileType?: FileType;
  status?: ReactNode;
  children?: ReactNode;
}) {
  let fileTypeLabel = "text";
  if (fileType === "pdf") {
    fileTypeLabel = "pdf";
  }
  if (fileType === "slides") {
    fileTypeLabel = "slides";
  }

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-canvas px-3 sm:px-4">
      <ButtonLink
        href={paths.library.getHref()}
        prefetch={false}
        variant="ghost"
        size="md"
        aria-label="Back to library"
        title="Back to library"
        className="max-sm:aspect-square max-sm:px-0"
      >
        <ArrowLeft />
        <span className="hidden sm:inline">Library</span>
      </ButtonLink>
      <div className="flex min-w-0 flex-1 items-center gap-2.5 border-s border-line ps-3">
        <h1 className="truncate text-sm font-medium text-fg sm:text-base" title={title}>
          {title}
        </h1>
        {fileType && (
          <span className="hidden shrink-0 font-mono text-xs text-fg-muted sm:inline">{fileTypeLabel}</span>
        )}
        {status}
      </div>
      <Surface isRow padding="xs" role="group" aria-label="Panels">
        {children}
      </Surface>
      <ProfileMenu signOutAction={signOut} creditRow={<CreditRow />} />
    </header>
  );
}
