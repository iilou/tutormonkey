import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { countRecent, LibraryBadge } from "../library-badge";

const now = Date.parse("2026-12-20T12:00:00Z");

function conversation(id: string, lastActivityAt: string) {
  return { id, title: id, created_at: lastActivityAt, last_activity_at: lastActivityAt };
}

test("counts chats active in the last seven days", () => {
  const conversations = [
    conversation("today", "2026-12-20T09:00:00Z"),
    conversation("six-days", "2026-12-14T13:00:00Z"),
    conversation("eight-days", "2026-12-12T09:00:00Z"),
  ];

  expect(countRecent(conversations, now)).toBe(2);
});

test("shows the document count and this week's chats", async () => {
  const second = makeDocument({ id: "doc-2", display_name: "Essay" });
  const recent = new Date().toISOString();
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), second])),
    http.get(`${API_URL}/conversations`, () => HttpResponse.json([conversation("one", recent)])),
  );

  renderWithQueryClient(<LibraryBadge />);

  expect(await screen.findByText("2 documents · 1 chat this week")).toBeInTheDocument();
});

test("still shows the document count when chats fail to load", async () => {
  server.use(http.get(`${API_URL}/conversations`, () => new HttpResponse(null, { status: 500 })));

  renderWithQueryClient(<LibraryBadge />);

  expect(await screen.findByText("1 document")).toBeInTheDocument();
});
