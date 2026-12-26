"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { EditableText } from "@/components/ui/editable-text";
import { PaperCover } from "@/components/ui/paper-cover";
import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";

import { MAX_DOCUMENT_NAME_LENGTH, useRenameDocument } from "../api/rename-document";
import { DocumentRowStatus } from "./document-row-status";

type DocumentRowProps = ComponentProps<"li"> & {
  document: DocumentMetadata;
  isOpen: boolean;
  onOpenChange: () => void;
  leading?: ReactNode;
};

export function DocumentRow({
  document,
  isOpen,
  onOpenChange,
  leading,
  className,
  children,
  ...props
}: DocumentRowProps) {
  const renameDocument = useRenameDocument({ mutationConfig: { meta: { showsErrorInForm: true } } });
  const name = document.display_name;
  const isAvailable = document.upload_status === "available";
  const isReady = document.index_status === "ready";

  let toggleLabel = `Expand ${name}`;
  let nameSize: "label" | "title" = "label";
  let coverSize: "xs" | "md" = "xs";
  if (isOpen) {
    toggleLabel = `Collapse ${name}`;
    nameSize = "title";
    coverSize = "md";
  }

  return (
    <li
      className={cn(
        "relative rounded-tray bg-surface hairline border-line-faint hover:bg-hover",
        isOpen && "border-line bg-hover",
        className,
      )}
      {...props}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={toggleLabel}
        onClick={onOpenChange}
        className={cn("absolute inset-0 cursor-pointer rounded-tray", isOpen && "bottom-auto h-17.5")}
      />
      {leading && (
        <div className="pointer-events-none absolute top-0 left-2 flex h-17.5 items-center gap-2">{leading}</div>
      )}
      <div className="pointer-events-none absolute top-0 right-4 flex h-17.5 items-center gap-3">
        <span className="max-sm:hidden">
          <DocumentRowStatus document={document} />
        </span>
        <span className="font-mono text-xs text-fg-muted max-sm:hidden">{document.file_type}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn("size-4 text-fg-secondary transition-transform duration-300 ease-out-soft", isOpen && "rotate-180")}
        />
      </div>
      <div
        className={cn(
          "pointer-events-none flex min-h-17.5 gap-x-4 py-[9px] pr-4 pl-4",
          leading && "pl-19.5",
          isOpen && "gap-x-5 pb-4 max-sm:flex-col max-sm:pt-17.5 max-sm:pl-4",
        )}
      >
        <div
          className={cn(
            "group/cover relative w-[39px] shrink-0 self-start transition-[width] duration-300 ease-out-soft",
            isOpen && "w-66 max-w-full",
          )}
        >
          <PaperCover
            name={name}
            fileType={document.file_type}
            imageUrl={document.cover_url}
            size={coverSize}
            variant="thumbnail"
          />
          {isOpen && isAvailable && (
            <Link
              href={paths.document.getHref(document.id)}
              prefetch={false}
              aria-label={`Open the cover of ${name}`}
              className="pointer-events-auto absolute inset-0 rounded-cover"
            />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div
            className={cn(
              "flex min-h-13 flex-col items-start justify-center pr-6 sm:pr-24",
              !isReady && "sm:pr-52",
              isOpen && "max-sm:pr-0",
            )}
          >
            <div className="pointer-events-auto relative max-w-full">
              <EditableText
                label={`Name of ${name}`}
                size={nameSize}
                value={name}
                maxLength={MAX_DOCUMENT_NAME_LENGTH}
                isRequired
                onSave={(nextName) =>
                  renameDocument.mutateAsync({ documentId: document.id, data: { display_name: nextName } })
                }
              />
            </div>
            <span className="sm:hidden">
              <DocumentRowStatus document={document} />
            </span>
          </div>
          <div
            className={cn(
              "grid flex-1 grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out-soft",
              isOpen && "pointer-events-auto grid-rows-[1fr]",
            )}
          >
            {isOpen && children}
          </div>
        </div>
      </div>
    </li>
  );
}
