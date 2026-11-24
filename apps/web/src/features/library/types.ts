export type ReadingPosition = { page: number } | { offset: number };

export type PendingDeletion = { id: string; title: string };

export type DocumentMetadata = {
  id: string;
  title: string;
  file_type: "pdf" | "text";
  file_size: number;
  upload_status: "pending" | "available" | "failed";
  reading_position: ReadingPosition | null;
  created_at: string;
  updated_at: string;
};

export type UploadAuthorization = {
  document_id: string;
  upload_url: string;
  headers: Record<string, string>;
};
