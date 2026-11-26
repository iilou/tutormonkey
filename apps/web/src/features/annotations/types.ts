import type { Citation, DocumentLocation } from "@/lib/document-location";

export type Annotation = {
  id: string;
  document_id: string;
  message_id: string | null;
  content: string;
  sources: DocumentLocation[];
  citations?: Citation[] | null;
  created_at: string;
};
