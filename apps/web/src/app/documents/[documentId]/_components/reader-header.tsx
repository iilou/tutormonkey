import { ArrowLeft, FileText } from "lucide-react";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/button";
import { paths } from "@/config/paths";
import { signOut } from "@/features/auth/actions";
import { ChatCreditRow } from "@/features/credits/components/chat-credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import type { FileType } from "@/types/api";

export function ReaderHeader({ title, fileType, status, children }: {
  title: string;
  fileType?: FileType;
  status?: ReactNode;
  children?: ReactNode;
}) {
  let fileTypeLabel = "Text";
  if (fileType === "pdf") {
    fileTypeLabel = "PDF";
  }
  if (fileType === "slides") {
    fileTypeLabel = "Slides";
  }

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-canvas px-3 sm:px-4">
      <ButtonLink
        href={paths.library.getHref()}
        prefetch={false}
        variant="ghost"
        size="lg"
        aria-label="Back to library"
        title="Back to library"
        className="max-sm:aspect-square max-sm:px-0"
      >
        <ArrowLeft />
        <span className="hidden sm:inline">Library</span>
      </ButtonLink>
      <div className="flex min-w-0 flex-1 items-center gap-2 border-s border-line ps-3">
        {fileType && <FileText aria-hidden="true" className="hidden size-4 shrink-0 text-fg-muted sm:block" />}
        <h1 className="truncate text-sm font-medium tracking-[-0.01em] text-fg sm:text-base" title={title}>
          {title}
        </h1>
        {fileType && (
          <span className="hidden shrink-0 text-2xs tracking-[0.04em] text-fg-muted uppercase sm:inline">
            {fileTypeLabel}
          </span>
        )}
        {status}
      </div>
      {children}
      <ProfileMenu signOutAction={signOut} creditRow={<ChatCreditRow />} />
    </header>
  );
}
