import { http, HttpResponse } from "msw";

import type { Annotation, Course, DocumentMetadata } from "@/types/api";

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
    course_id: null,
    created_at: "2026-11-01T10:00:00Z",
    cover_url: null,
    ...changes,
  };
}

export function makeAnnotation(changes: Partial<Annotation> = {}): Annotation {
  return {
    id: "annotation-1",
    document_id: "doc-1",
    message_id: "message-1",
    content: "Mitochondria make energy [[S1]].",
    sources: [{ kind: "pdf", page: 2 }],
    citations: [
      {
        source_id: "S1",
        document_id: "doc-1",
        display_name: "Biology notes.pdf",
        location: { kind: "pdf", page: 2 },
        available: true,
      },
    ],
    created_at: "2026-11-02T10:00:00Z",
    ...changes,
  };
}

export function makeCourse(changes: Partial<Course> = {}): Course {
  return {
    id: "course-1",
    name: "Linear Algebra",
    description: "",
    created_at: "2026-12-01T10:00:00Z",
    documents: [],
    ...changes,
  };
}

export const handlers = [
  http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument()])),
  http.get(`${API_URL}/courses`, () => HttpResponse.json([])),
  http.get(`${API_URL}/profile`, () => HttpResponse.json({ username: "ada", avatar_url: null })),
  http.get(`${API_URL}/credits`, () => HttpResponse.json({ chat: 1.4, indexing: 1.4, cap: 1.4 })),
  http.get(`${API_URL}/documents/:documentId/annotations`, () => HttpResponse.json([makeAnnotation()])),
  http.get(`${API_URL}/documents/:documentId/sections`, () => HttpResponse.json([])),
];
