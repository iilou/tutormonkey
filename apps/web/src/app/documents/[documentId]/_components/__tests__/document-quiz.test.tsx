import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument, makeQuiz, makeQuizQuestion } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Conversation, Message, Quiz } from "@/types/api";

import { DocumentChat } from "../document-chat";

class HiddenIntersectionObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}

  observe() {
    this.callback([{ isIntersecting: false } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }

  disconnect() {}
}

const conversation: Conversation = {
  id: "conv-1",
  title: "Cells",
  created_at: "2026-12-01T09:00:00Z",
  last_activity_at: "2026-12-01T09:00:00Z",
};
const intro = "Here's a quiz on the whole book.";

let messages: Message[];
let quizzes: Quiz[];
let creations: { messageId: unknown; body: unknown }[];
let refusal: { status: number; detail: string } | null;

function makeMessage(changes: Partial<Message>): Message {
  return {
    id: "question-0",
    role: "user",
    content: "Quiz me",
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

const quizReply = makeMessage({ id: "reply-1", role: "assistant", content: intro, has_quiz: true, is_quiz_intro: true });

beforeAll(() => vi.stubGlobal("IntersectionObserver", HiddenIntersectionObserver));
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  messages = [];
  quizzes = [];
  creations = [];
  refusal = null;
  server.use(
    http.get(`${API_URL}/documents/doc-1`, () => HttpResponse.json(makeDocument())),
    http.get(`${API_URL}/conversations`, () => HttpResponse.json([conversation])),
    http.get(`${API_URL}/models`, () =>
      HttpResponse.json([
        { id: "qwen3:4b", label: "Qwen", provider: "ollama", tier: "free", cost_level: "free", is_local: true },
      ]),
    ),
    http.get(`${API_URL}/conversations/conv-1/messages`, () => HttpResponse.json(messages)),
    http.get(`${API_URL}/conversations/conv-1/quizzes`, () => HttpResponse.json(quizzes)),
    http.put(`${API_URL}/messages/:messageId/quiz`, async ({ params, request }) => {
      creations.push({ messageId: params.messageId, body: await request.json() });
      if (refusal) {
        return HttpResponse.json({ detail: refusal.detail }, { status: refusal.status });
      }
      quizzes = [makeQuiz()];
      return HttpResponse.json(quizzes[0]);
    }),
    http.post(`${API_URL}/conversations/conv-1/messages/stream`, async ({ request }) => {
      const { question } = (await request.json()) as { question: string };
      const isQuiz = question.startsWith("Quiz");
      const reply = isQuiz ? quizReply : makeMessage({ id: "reply-2", role: "assistant", content: "A hint." });
      messages = [...messages, makeMessage({ id: `question-${messages.length}`, content: question }), reply];
      const done = { message_id: reply.id, status: "completed", citations: [], has_quiz: isQuiz };
      return new HttpResponse(`event: done\ndata: ${JSON.stringify(done)}\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    }),
  );
});

function openChat() {
  const onReplyFinished = vi.fn();
  renderWithQueryClient(
    <DocumentChat
      documentId="doc-1"
      initialConversationId={null}
      scopeCourses={[]}
      reader={{ selections: [], currentPassage: null, page: 1, fileType: "pdf", onRemoveSelection: () => {} }}
      renderMessageAction={() => null}
      onReplyFinished={onReplyFinished}
    />,
  );
  return { onReplyFinished };
}

async function ask(text: string) {
  await userEvent.type(await screen.findByLabelText("Question"), text);
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
}

test("asking for a quiz in chat puts one in the reply, and the question box stays", async () => {
  const { onReplyFinished } = openChat();

  await ask("Quiz me");

  expect(await screen.findByRole("region", { name: "Quiz" })).toBeInTheDocument();
  expect(screen.getByText(intro)).toBeInTheDocument();
  expect(screen.getByLabelText("Question")).toBeEnabled();
  expect(creations).toEqual([{ messageId: "reply-1", body: { model: "qwen3:4b" } }]);
  expect(onReplyFinished).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Quiz me" })).not.toBeInTheDocument();
});

test("a question asked mid-quiz is answered, and the drafted answer is kept", async () => {
  messages = [quizReply];
  quizzes = [makeQuiz({ questions: [makeQuizQuestion({ kind: "short_answer", options: [] })] })];
  openChat();
  await userEvent.type(await screen.findByLabelText("Your answer"), "It moves");

  await ask("Give me a hint");

  expect(await screen.findByText("A hint.")).toBeInTheDocument();
  expect(screen.getByLabelText("Your answer")).toHaveValue("It moves");
  expect(creations).toEqual([]);
});

test("opening a conversation with an unmade quiz waits for the reader to start it", async () => {
  messages = [quizReply];
  openChat();

  const start = await screen.findByRole("button", { name: "Start quiz" });
  expect(creations).toEqual([]);
  await waitFor(() => expect(start).toBeEnabled());
  await userEvent.click(start);

  expect(await screen.findByRole("region", { name: "Quiz" })).toBeInTheDocument();
  expect(creations).toHaveLength(1);
});

test("a quiz the server can't make for now can be started again", async () => {
  refusal = { status: 503, detail: "The model provider is unavailable." };
  openChat();

  await ask("Quiz me");

  expect(await screen.findByRole("alert")).toHaveTextContent("The model provider is unavailable.");
  refusal = null;
  await userEvent.click(await screen.findByRole("button", { name: "Start quiz" }));
  expect(await screen.findByRole("region", { name: "Quiz" })).toBeInTheDocument();
});

test("pages the document doesn't have are explained in the reply, with nothing to retry", async () => {
  refusal = { status: 422, detail: "This document has 12 pages." };
  openChat();

  await ask("Quiz me on pages 90 to 95");

  expect(await screen.findByText("This document has 12 pages.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Start quiz" })).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a failed quiz load says so on the reply and can be retried", async () => {
  messages = [quizReply];
  quizzes = [makeQuiz()];
  let isBroken = true;
  server.use(
    http.get(`${API_URL}/conversations/conv-1/quizzes`, () => {
      if (isBroken) {
        return HttpResponse.json({}, { status: 500 });
      }
      return HttpResponse.json(quizzes);
    }),
  );
  openChat();

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load the quiz.");
  isBroken = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByRole("region", { name: "Quiz" })).toBeInTheDocument();
});

test("every quiz in a conversation stays on its own reply", async () => {
  messages = [quizReply, { ...quizReply, id: "reply-9" }];
  quizzes = [makeQuiz(), makeQuiz({ id: "quiz-2", message_id: "reply-9", topic: "enzymes" })];
  openChat();

  expect(await screen.findAllByRole("region", { name: "Quiz" })).toHaveLength(2);
  expect(screen.getByText("Quiz: enzymes")).toBeInTheDocument();
});

test.each([
  ["open", true],
  ["skipped", false],
] as const)("the way back to a quiz follows the newest one, %s here", async (status, isOffered) => {
  messages = [quizReply, { ...quizReply, id: "reply-9" }];
  const newest = makeQuiz({ id: "quiz-2", message_id: "reply-9", questions: [makeQuizQuestion({ status })] });
  quizzes = [makeQuiz(), newest];
  openChat();

  expect(await screen.findAllByRole("region", { name: "Quiz" })).toHaveLength(2);
  await waitFor(() =>
    expect(screen.queryAllByRole("button", { name: "Back to quiz" })).toHaveLength(isOffered ? 1 : 0),
  );
});
