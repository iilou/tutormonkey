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
        size: "sm",
        className: cn(
          "px-2 font-mono hover:bg-active",
          state.isDanger && "bg-danger-surface text-danger hover:bg-danger-surface hover:text-danger",
        ),
      })}
    >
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
