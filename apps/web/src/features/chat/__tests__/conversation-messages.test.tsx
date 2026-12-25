import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useEffect, useState } from "react";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Message } from "@/types/api";

import { MESSAGE_PAGE_SIZE, useMessages } from "../api/get-messages";
import { ConversationMessages } from "../components/conversation-messages";
import type { LiveReply } from "../hooks/use-chat-stream";

const activeObservers = new Set<() => void>();

class FakeIntersectionObserver {
  private readonly report: () => void;

  constructor(callback: IntersectionObserverCallback) {
    const entry = { isIntersecting: true } as IntersectionObserverEntry;
    this.report = () => callback([entry], this as unknown as IntersectionObserver);
  }

  observe() {
    activeObservers.add(this.report);
  }

  disconnect() {
    activeObservers.delete(this.report);
  }
}

beforeAll(() => vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver));
afterEach(() => activeObservers.clear());
afterAll(() => vi.unstubAllGlobals());

const OLDER_COUNT = 3;
const history = Array.from({ length: MESSAGE_PAGE_SIZE + OLDER_COUNT }, (_, index) => makeMessage(index));
const newestQuestion = `Question ${history.length - 1}`;

function makeMessage(index: number): Message {
  return {
    id: `message-${index}`,
    role: "user",
    content: `Question ${index}`,
    status: "completed",
    model: null,
    scope: null,
    citations: [],
    annotation: null,
    created_at: "2026-12-01T10:00:00Z",
  };
}

function serveHistory() {
  const requests: (string | null)[] = [];
  server.use(
    http.get(`${API_URL}/conversations/conv-1/messages`, ({ request }) => {
      const before = new URL(request.url).searchParams.get("before");
      requests.push(before);
      let end = history.length;
      if (before !== null) {
        end = history.findIndex((message) => message.id === before);
      }
      return HttpResponse.json(history.slice(Math.max(0, end - MESSAGE_PAGE_SIZE), end));
    }),
  );
  return requests;
}

function Conversation({ liveReply = null }: { liveReply?: LiveReply | null }) {
  const messagesQuery = useMessages({ conversationId: "conv-1" });
  return (
    <ConversationMessages
      messagesQuery={messagesQuery}
      liveReply={liveReply}
      documentId="doc-1"
      conversationId="conv-1"
      renderMessageAction={() => null}
    />
  );
}

function scrollToTop() {
  act(() => activeObservers.forEach((report) => report()));
}

function shownQuestions() {
  return screen.getAllByText(/^Question \d+$/).map((question) => question.textContent);
}

test("loads the newest page of messages, then older ones at the top", async () => {
  const requests = serveHistory();
  renderWithQueryClient(<Conversation />);

  await screen.findByText(newestQuestion);
  expect(shownQuestions()).toEqual(history.slice(OLDER_COUNT).map((message) => message.content));

  scrollToTop();

  await screen.findByText("Question 0");
  expect(shownQuestions()).toEqual(history.map((message) => message.content));
  expect(requests).toEqual([null, `message-${OLDER_COUNT}`]);
  expect(activeObservers.size).toBe(0);
});

test("keeps the loaded messages when older ones fail, and retries on request", async () => {
  serveHistory();
  renderWithQueryClient(<Conversation />);
  await screen.findByText(newestQuestion);
  server.use(
    http.get(`${API_URL}/conversations/conv-1/messages`, () => HttpResponse.json({}, { status: 500 }), { once: true }),
  );

  scrollToTop();
  const retry = await screen.findByRole("button", { name: "Retry earlier messages" });

  expect(screen.getByText(newestQuestion)).toBeInTheDocument();
  expect(activeObservers.size).toBe(0);
  await userEvent.click(retry);
  expect(await screen.findByText("Question 0")).toBeInTheDocument();
});

test("returns to the bottom when a question is sent", async () => {
  serveHistory();
  const { container, rerender } = renderConversation();
  await screen.findByText(newestQuestion);
  const scrollArea = container.firstElementChild as HTMLElement;
  scrollArea.scrollTop = -400;

  rerender({ question: "What is new?", content: "" });

  expect(screen.getByText("What is new?")).toBeInTheDocument();
  await waitFor(() => expect(scrollArea.scrollTop).toBe(0));
});

function renderConversation() {
  let showReply: (reply: LiveReply) => void = () => {};
  function Host() {
    const [liveReply, setLiveReply] = useState<LiveReply | null>(null);
    useEffect(() => {
      showReply = setLiveReply;
    }, []);
    return <Conversation liveReply={liveReply} />;
  }
  const { container } = renderWithQueryClient(<Host />);
  return { container, rerender: (reply: LiveReply) => act(() => showReply(reply)) };
}
