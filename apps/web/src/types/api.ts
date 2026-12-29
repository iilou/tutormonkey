export type PdfLocation = { kind: "pdf"; page: number };

export type SlideLocation = { kind: "slide"; slide: number };

export type DocumentLocation = PdfLocation | SlideLocation;

export type ReaderPassage = DocumentLocation & { text: string };

export type FileType = "pdf" | "slides";

export type Bookmark = { page: number; page_offset: number };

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
  course_id: string;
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
  is_unsorted: boolean;
  note_count: number;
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
  note: SavedNote | null;
  has_quiz: boolean;
  is_quiz_intro: boolean;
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

export type SavedNote = {
  id: string;
  course_id: string;
  course_name: string;
};

export type PageLink = {
  id: string;
  document_id: string;
  display_name: string;
  location: DocumentLocation;
};

export type Note = {
  id: string;
  course_id: string;
  message_id: string | null;
  parent_id: string | null;
  title: string;
  content: string;
  citations: Citation[];
  page_links: PageLink[];
  created_at: string;
};

export type PageRange = { start: number; end: number };

export type QuizVerdict = "correct" | "partial" | "incorrect";

export type KeyPointMark = "full" | "partial" | "missing";

export type QuizOption = { id: string; text: string };

export type QuizKeyPoint = {
  id: string;
  text: string;
  mark: KeyPointMark | null;
  answer_phrase: string | null;
  note: string | null;
  citation: Citation;
};

export type QuizIncorrectClaim = { claim: string; correction: string; citation: Citation };

export type QuizResult = {
  correct_option_id: string | null;
  explanation: string | null;
  citation: Citation | null;
  key_points: QuizKeyPoint[];
  incorrect_claims: QuizIncorrectClaim[];
};

export type QuizQuestion = {
  id: string;
  position: number;
  kind: "multiple_choice" | "short_answer";
  question: string;
  options: QuizOption[];
  status: "open" | "answered" | "unknown" | "skipped";
  answer: string | null;
  verdict: QuizVerdict | null;
  result: QuizResult | null;
};

export type QuizSummary = {
  correct: number;
  partial: number;
  incorrect: number;
  missed: { text: string; citation: Citation }[];
};

export type Quiz = {
  id: string;
  conversation_id: string;
  message_id: string;
  document_id: string;
  document_name: string;
  file_type: FileType;
  pages: PageRange | null;
  topic: string | null;
  created_at: string;
  exhausted_at: string | null;
  questions: QuizQuestion[];
  summary: QuizSummary;
  notice: string | null;
};
