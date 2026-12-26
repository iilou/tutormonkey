import type { MessageScope } from "@/types/api";

const scopeTags = {
  global: "(global)",
  course: "(course)",
  none: "(blind)",
} as const;

type AssistantMetaProps = {
  model: string | null;
  scope?: MessageScope | null;
  status: string | null;
};

export function AssistantMeta({ model, scope = null, status }: AssistantMetaProps) {
  let label = model ?? "assistant";
  if (scope && scope !== "document") {
    label = `${label} ${scopeTags[scope]}`;
  }
  return (
    <p className="flex items-center justify-between gap-2 font-mono text-xs text-fg-muted">
      <span className="truncate">
        <span className="sr-only">Assistant </span>
        {label}
      </span>
      {status && <span className="shrink-0">{status}</span>}
    </p>
  );
}
