import { http, HttpResponse } from "msw";

import type { Note, Course, DocumentMetadata, Quiz, QuizQuestion } from "@/types/api";

export const API_URL = "http://api.test";

export function makeDocument(changes: Partial<DocumentMetadata> = {}): DocumentMetadata {
  return {
    id: "doc-1",
    title: "Biology notes.pdf",
    display_name: "Biology notes.pdf",
    file_type: "pdf",
    file_size: 2048,
    upload_status: "available",
    index_status: "ready",
    index_error: null,
    course_id: "course-1",
    created_at: "2026-11-01T10:00:00Z",
    cover_url: null,
    ...changes,
  };
}

export function makeNote(changes: Partial<Note> = {}): Note {
  return {
    id: "note-1",
    course_id: "course-1",
    message_id: "message-1",
    parent_id: null,
    title: "Cell energy",
    content: "Mitochondria make energy [[S1]].",
    citations: [
      {
        source_id: "S1",
        document_id: "doc-1",
        display_name: "Biology notes.pdf",
        location: { kind: "pdf", page: 2 },
        available: true,
      },
    ],
    page_links: [],
    created_at: "2026-11-02T10:00:00Z",
    ...changes,
  };
}

export function makeCourse(changes: Partial<Course> = {}): Course {
  return {
    id: "course-1",
    name: "Linear Algebra",
    description: "",
    is_unsorted: false,
    note_count: 0,
    created_at: "2026-12-01T10:00:00Z",
    documents: [],
    ...changes,
  };
}

export function makeQuizQuestion(changes: Partial<QuizQuestion> = {}): QuizQuestion {
  return {
    id: "question-1",
    position: 0,
    kind: "multiple_choice",
    question: "Where does the middle key go in a split?",
    options: [
      { id: "A", text: "It is deleted" },
      { id: "B", text: "It moves up" },
      { id: "C", text: "It stays" },
      { id: "D", text: "It moves to the root" },
    ],
    status: "open",
    answer: null,
    verdict: null,
    result: null,
    ...changes,
  };
}

export function makeQuiz(changes: Partial<Quiz> = {}): Quiz {
  return {
    id: "quiz-1",
    conversation_id: "conv-1",
    message_id: "reply-1",
    document_id: "doc-1",
    document_name: "Biology notes.pdf",
    file_type: "pdf",
    pages: null,
    topic: null,
    created_at: "2026-12-01T10:00:00Z",
    exhausted_at: null,
    questions: [makeQuizQuestion()],
    summary: { correct: 0, partial: 0, incorrect: 0, missed: [] },
    notice: null,
    ...changes,
  };
}

export const handlers = [
  http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument()])),
  http.get(`${API_URL}/courses`, () => HttpResponse.json([])),
  http.get(`${API_URL}/profile`, () => HttpResponse.json({ username: "ada", avatar_url: null })),
  http.get(`${API_URL}/credits`, () => HttpResponse.json({ chat: 1.4, indexing: 1.4, cap: 1.4 })),
  http.get(`${API_URL}/courses/:courseId/notes`, () => HttpResponse.json([makeNote()])),
  http.get(`${API_URL}/documents/:documentId/content-url`, () =>
    HttpResponse.json({ content_url: "https://files.example.com/document" }),
  ),
  http.get(`${API_URL}/documents/:documentId/bookmark`, () => HttpResponse.json(null)),
  http.get(`${API_URL}/documents/:documentId/sections`, () => HttpResponse.json([])),
  http.get(`${API_URL}/conversations/:conversationId/quizzes`, () => HttpResponse.json([])),
];
