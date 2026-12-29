import { useQueryClient } from "@tanstack/react-query";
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
let reportAddon: (pixelsInView: number) => void = () => {};

class FakeIntersectionObserver {
  private readonly report: () => void;
  private readonly callback: IntersectionObserverCallback;
  private readonly ignoredEdge: number;

  constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
    this.callback = callback;
    this.ignoredEdge = -parseInt(options.rootMargin ?? "0", 10);
    this.report = () => this.tell(true);
  }

  private tell(isIntersecting: boolean) {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }

  observe(element: HTMLElement) {
    if (element.dataset.messageAddon) {
      reportAddon = (pixelsInView) => act(() => this.tell(pixelsInView > this.ignoredEdge));
      return;
    }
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
    note: null,
    has_quiz: false,
    is_quiz_intro: false,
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

function Conversation({ liveReply = null, returnTo }: { liveReply?: LiveReply | null; returnTo?: string }) {
  const messagesQuery = useMessages({ conversationId: "conv-1" });
  return (
    <ConversationMessages
      messagesQuery={messagesQuery}
      liveReply={liveReply}
      documentId="doc-1"
      conversationId="conv-1"
      extras={{
        returnTarget: returnTo ? { messageId: returnTo, label: "Back to quiz" } : null,
        renderAction: () => null,
        renderAddon: (message) => <p>Quiz on {message.id}</p>,
      }}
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
  const retry = await screen.findByRole("button", { name: "Try again" });

  expect(screen.getByText(newestQuestion)).toBeInTheDocument();
  expect(activeObservers.size).toBe(0);
  await userEvent.click(retry);
  expect(await screen.findByText("Question 0")).toBeInTheDocument();
});

test("returns to the bottom when a question is sent", async () => {
  serveHistory();
  const { container, rerender } = renderConversation();
  await screen.findByText(newestQuestion);
  const scrollArea = container.firstElementChild?.firstElementChild as HTMLElement;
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

describe("the way back to a quiz", () => {
  const scrolledTo: (string | undefined)[] = [];

  beforeEach(() => {
    scrolledTo.length = 0;
    HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
      scrolledTo.push(this.dataset.messageAddon);
    };
  });

  function serveQuizReply(index: number) {
    const original = history[index];
    history[index] = { ...original, role: "assistant", content: "Here's a quiz.", has_quiz: true };
    onTestFinished(() => {
      history[index] = original;
    });
    return serveHistory();
  }

  test("shows only while the quiz is out of view, and scrolls to it", async () => {
    const index = history.length - 5;
    serveQuizReply(index);
    renderWithQueryClient(<Conversation returnTo={`message-${index}`} />);
    await screen.findByText(newestQuestion);
    expect(screen.queryByRole("button", { name: "Back to quiz" })).not.toBeInTheDocument();

    reportAddon(0);
    await userEvent.click(screen.getByRole("button", { name: "Back to quiz" }));
    expect(scrolledTo).toEqual([`message-${index}`]);

    reportAddon(300);
    expect(screen.queryByRole("button", { name: "Back to quiz" })).not.toBeInTheDocument();
  });

  test("still offers the way back when only a sliver of the quiz is in view", async () => {
    serveQuizReply(OLDER_COUNT);
    renderWithQueryClient(<Conversation returnTo={`message-${OLDER_COUNT}`} />);
    await screen.findByText(newestQuestion);

    reportAddon(3);

    expect(screen.getByRole("button", { name: "Back to quiz" })).toBeInTheDocument();
  });

  test("loads earlier messages when the quiz is among them, and jumps once", async () => {
    const requests = serveQuizReply(0);
    renderWithQueryClient(<Conversation returnTo="message-0" />);
    await screen.findByText(newestQuestion);

    await userEvent.click(screen.getByRole("button", { name: "Back to quiz" }));

    expect(await screen.findByText("Quiz on message-0")).toBeInTheDocument();
    expect(requests).toEqual([null, `message-${OLDER_COUNT}`]);
    expect(scrolledTo).toEqual(["message-0"]);
  });
});

function RefreshButton() {
  const queryClient = useQueryClient();
  return <button onClick={() => void queryClient.invalidateQueries()}>Refresh</button>;
}

test("a failed refresh keeps the loaded messages and offers a retry", async () => {
  serveHistory();
  renderWithQueryClient(
    <>
      <Conversation />
      <RefreshButton />
    </>,
  );
  await screen.findByText(newestQuestion);
  server.use(
    http.get(`${API_URL}/conversations/conv-1/messages`, () => HttpResponse.json({}, { status: 500 }), { once: true }),
  );

  await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

  expect(await screen.findByText("Couldn’t load the newest messages.")).toBeInTheDocument();
  expect(screen.getByText(newestQuestion)).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  await waitFor(() => expect(screen.queryByText("Couldn’t load the newest messages.")).not.toBeInTheDocument());
});
