import type { DocumentIndexStatus } from "./types";

export function isIndexing(state: DocumentIndexStatus | null | undefined) {
  return state?.status === "pending" || state?.status === "processing";
}

export function latestIndexStatus(
  current: DocumentIndexStatus | null | undefined, incoming: DocumentIndexStatus,
) {
  return current && (current.version ?? 0) > (incoming.version ?? 0) ? current : incoming;
}
