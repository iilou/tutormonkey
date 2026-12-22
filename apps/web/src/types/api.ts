export type PdfLocation = { kind: "pdf"; page: number };

export type TextLocation = { kind: "text"; start: number; end: number };

export type SlideLocation = { kind: "slide"; slide: number };

export type DocumentLocation = PdfLocation | TextLocation | SlideLocation;

export type ReaderPassage = DocumentLocation & { text: string };

export type FileType = "pdf" | "text" | "slides";

export type DocumentSection = {
  id: string;
  title: string;
  level: number;
  start_page: number;
  end_page: number;
  children: DocumentSection[];
};

export type UploadStatus = "pending" | "available" | "failed";

export type IndexStatus = "queued" | "processing" | "ready" | "failed";

export type DocumentMetadata = {
  id: string;
  title: string;
  display_name: string;
  file_type: FileType;
  file_size: number;
  upload_status: UploadStatus;
  index_status: IndexStatus | null;
  index_error: string | null;
  course_id: string | null;
  created_at: string;
  cover_url: string | null;
};

export type CourseDocument = {
  id: string;
  display_name: string;
  file_type: FileType;
};

export type Course = {
  id: string;
  name: string;
  description: string;
  created_at: string;
  documents: CourseDocument[];
};

export type Citation = {
  source_id: string;
  document_id: string | null;
  display_name: string | null;
  location: DocumentLocation;
  available: boolean;
};

export type Conversation = {
  id: string;
  title: string;
  created_at: string;
  last_activity_at: string;
};

export type MessageStatus = "completed" | "stopped" | "failed";

export type MessageScope = "global" | "document" | "course" | "none";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: MessageStatus;
  model: string | null;
  scope: MessageScope | null;
  citations: Citation[];
  created_at: string;
};

export type Profile = {
  username: string | null;
  avatar_url: string | null;
};

export type Credits = {
  chat: number;
  indexing: number;
  cap: number;
};

export type CostLevel = "free" | "cheap" | "pricey";

export type ChatModel = {
  id: string;
  label: string;
  provider: string;
  tier: string;
  cost_level: CostLevel;
  is_local: boolean;
};

export type Annotation = {
  id: string;
  document_id: string;
  message_id: string | null;
  content: string;
  sources: DocumentLocation[];
  citations: Citation[];
  created_at: string;
};
