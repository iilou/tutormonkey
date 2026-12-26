import { CircleAlert, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

import { chipStyles } from "@/components/ui/chip";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";

import { isIndexing } from "../api/get-documents";

type PillState = {
  label: string;
  icon?: ReactNode;
  title?: string;
};

export function DocumentStatusPill({ document, className }: { document: DocumentMetadata; className?: string }) {
  const state = describeStatus(document);
  if (!state) {
    return null;
  }

  return (
    <span
      role="status"
      title={state.title}
      className={chipStyles({
        tone: "context",
        size: "xs",
        className: cn(
          "hairline border-line bg-popover text-fg backdrop-blur-md hover:bg-popover [&>svg]:text-fg",
          className,
        ),
      })}
    >
      {state.icon}
      <span>{state.label}</span>
    </span>
  );
}

function describeStatus(document: DocumentMetadata): PillState | null {
  const failedIcon = <CircleAlert aria-hidden="true" />;
  if (document.upload_status === "pending") {
    return { label: "Upload pending" };
  }
  if (document.upload_status === "failed") {
    return { label: "Upload failed", icon: failedIcon };
  }
  if (isIndexing(document)) {
    return { label: "Indexing", icon: <LoaderCircle aria-hidden="true" className="animate-spin" /> };
  }
  if (document.index_status === "failed") {
    return { label: "Indexing failed", icon: failedIcon, title: document.index_error ?? undefined };
  }
  return null;
}
