export type Conversation = {
  id: string;
  document_id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "pending" | "streaming" | "completed" | "failed" | "cancelled";
  created_at: string;
  model?: string | null;
};

export type ConversationEntry =
  | { kind: "saved"; message: Message }
  | { kind: "live"; message: Pick<Message, "role" | "content" | "status" | "model"> };

export type ChatModel = {
  id: string;
  label: string;
  provider?: string;
  local?: boolean;
  library_evidence?: boolean;
  tier: "Economy" | "Intermediate" | "General purpose" | "Free local testing";
};
