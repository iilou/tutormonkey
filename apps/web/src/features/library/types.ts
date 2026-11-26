import type { ReadingPosition } from "@/lib/document-location";

export type PendingDeletion = { id: string; title: string };

export type DocumentIndexStatus = {
  status: "pending" | "processing" | "ready" | "failed";
  active: boolean;
  version: number | null;
  error_code: string | null;
  can_retry: boolean;
};

export type DocumentMetadata = {
  id: string;
  title: string;
  file_type: "pdf" | "text";
  file_size: number;
  upload_status: "pending" | "available" | "failed";
  reading_position: ReadingPosition | null;
  created_at: string;
  updated_at: string;
  indexing?: DocumentIndexStatus | null;
};

export type UploadAuthorization = {
  document_id: string;
  upload_url: string;
  headers: Record<string, string>;
};
