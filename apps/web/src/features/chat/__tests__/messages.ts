import type { Message } from "@/types/api";

export function makeQuestion(id: string, changes: Partial<Message> = {}): Message {
  return {
    id,
    role: "user",
    content: `Question ${id}`,
    status: "completed",
    model: null,
    scope: null,
    citations: [],
    annotation: null,
    has_quiz: false,
    is_quiz_intro: false,
    created_at: "2026-12-01T10:00:00Z",
    ...changes,
  };
}

export function makeReply(id: string, changes: Partial<Message> = {}): Message {
  return makeQuestion(id, { role: "assistant", content: `Reply ${id}`, model: "gpt-6-luna", ...changes });
}
