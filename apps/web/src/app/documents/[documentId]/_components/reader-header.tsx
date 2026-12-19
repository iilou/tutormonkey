import { ArrowLeft, FileText } from "lucide-react";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/button";
import { chipStyles } from "@/components/ui/chip";
import { ControlTray } from "@/components/ui/control-tray";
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
        isMono
        aria-label="Back to library"
        title="Back to library"
        className="max-sm:aspect-square max-sm:px-0"
      >
        <ArrowLeft />
        <span className="hidden sm:inline">library</span>
      </ButtonLink>
      <div className="flex min-w-0 flex-1 items-center gap-2.5 border-s border-line ps-3">
        <h1 className="truncate text-sm font-semibold tracking-[-0.02em] text-fg sm:text-base" title={title}>
          {title}
        </h1>
        {fileType && (
          <span className={chipStyles({ tone: "label", size: "xs", className: "hidden sm:inline-flex" })}>
            <FileText aria-hidden="true" />
            {fileTypeLabel}
          </span>
        )}
        {status}
      </div>
      <ControlTray role="group" aria-label="Panels">
        {children}
      </ControlTray>
      <ProfileMenu signOutAction={signOut} creditRow={<CreditRow />} />
    </header>
  );
}
