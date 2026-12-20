import { CircleAlert } from "lucide-react";

import { chipStyles } from "@/components/ui/chip";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";

type PillState = {
  label: string;
  isDanger: boolean;
  title?: string;
};

export function DocumentStatusPill({ document }: { document: DocumentMetadata }) {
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
          "shrink-0 hairline border-line bg-transparent text-fg-secondary hover:bg-transparent hover:text-fg-secondary",
          state.isDanger && "text-danger hover:text-danger [&>svg]:text-danger",
        ),
      })}
    >
      {state.isDanger && <CircleAlert aria-hidden="true" />}
      {state.label}
    </span>
  );
}

function describeStatus(document: DocumentMetadata): PillState | null {
  if (document.upload_status === "pending") {
    return { label: "upload pending", isDanger: false };
  }
  if (document.upload_status === "failed") {
    return { label: "upload failed", isDanger: true };
  }
  if (document.index_status === "queued") {
    return { label: "queued", isDanger: false };
  }
  if (document.index_status === "processing") {
    return { label: "indexing", isDanger: false };
  }
  if (document.index_status === "failed") {
    return { label: "failed", isDanger: true, title: document.index_error ?? undefined };
  }
  return null;
}
