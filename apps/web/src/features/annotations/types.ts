import type { ReaderLocation } from "@/features/reader/reader-context";

export type Annotation = {
  id: string;
  document_id: string;
  message_id: string | null;
  content: string;
  sources: ReaderLocation[];
  created_at: string;
};
