import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument, makeQuiz, makeQuizQuestion } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Conversation, DocumentMetadata, Quiz } from "@/types/api";

import { DocumentChat } from "../document-chat";

const conversation: Conversation = {
  id: "conv-1",
  title: "Cells",
  created_at: "2026-12-01T09:00:00Z",
  last_activity_at: "2026-12-01T09:00:00Z",
};
const summary = { correct: 0, partial: 0, incorrect: 0, missed: [] };

let conversations: Conversation[];
let quizzes: Quiz[];
let starts: unknown[];

function serve({ document = {}, hasConversation = true, refusal = "" }: {
  document?: Partial<DocumentMetadata>;
  hasConversation?: boolean;
  refusal?: string;
} = {}) {
  conversations = hasConversation ? [conversation] : [];
  quizzes = [];
  starts = [];
  server.use(
    http.get(`${API_URL}/documents/doc-1`, () => HttpResponse.json(makeDocument(document))),
    http.get(`${API_URL}/conversations`, () => HttpResponse.json(conversations)),
    http.get(`${API_URL}/models`, () =>
      HttpResponse.json([
        { id: "qwen3:4b", label: "Qwen", provider: "ollama", tier: "free", cost_level: "free", is_local: true },
      ]),
    ),
    http.get(`${API_URL}/conversations/:id/messages`, () => HttpResponse.json([])),
    http.get(`${API_URL}/conversations/:id/quizzes`, () => HttpResponse.json(quizzes)),
    http.post(`${API_URL}/documents/doc-1/quizzes`, async ({ request }) => {
      starts.push(await request.json());
      if (refusal) {
        return HttpResponse.json({ detail: refusal }, { status: 409 });
      }
      conversations = [conversation];
      quizzes = [makeQuiz()];
      return HttpResponse.json(quizzes[0], { status: 201 });
    }),
    http.post(`${API_URL}/quizzes/quiz-1/end`, () => {
      quizzes = [makeQuiz({ ended_at: "2026-12-01T11:00:00Z", summary })];
      return HttpResponse.json(quizzes[0]);
    }),
  );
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

async function clickQuizMe() {
  const button = await screen.findByRole("button", { name: "Quiz me" });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

test("quiz me replaces the question box, and End quiz brings it back with a card", async () => {
  const { onReplyFinished } = serve();
  await screen.findByLabelText("Question");

  await clickQuizMe();

  expect(await screen.findByRole("region", { name: "Quiz" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Question")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Quiz me" })).toBeDisabled();
  expect(starts).toEqual([{ model: "qwen3:4b", conversation_id: "conv-1", prompt: null }]);
  expect(onReplyFinished).toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "End quiz" }));

  expect(await screen.findByLabelText("Question")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Finished quiz" })).toBeInTheDocument();
});

test("a failed quiz load says so and does not offer a new quiz", async () => {
  serve();
  quizzes = [makeQuiz()];
  let isBroken = true;
  server.use(
    http.get(`${API_URL}/conversations/:id/quizzes`, () => {
      if (isBroken) {
        return HttpResponse.json({ detail: "Something went wrong. Try again." }, { status: 500 });
      }
      return HttpResponse.json(quizzes);
    }),
  );

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load your quizzes.");
  expect(screen.getByRole("button", { name: "Quiz me" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Question"), "quiz me");
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(starts).toEqual([]);
  expect(screen.getByLabelText("Question")).toHaveValue("quiz me");

  isBroken = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByRole("region", { name: "Quiz" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a quiz that finishes starting does not pull the reader out of another conversation", async () => {
  serve();
  const other = { ...conversation, id: "conv-2", title: "Trees" };
  conversations = [conversation, other];
  let finishStart = () => {};
  const isStarted = new Promise<void>((resolve) => {
    finishStart = resolve;
  });
  server.use(
    http.get(`${API_URL}/conversations/conv-2/quizzes`, () => HttpResponse.json([])),
    http.post(`${API_URL}/documents/doc-1/quizzes`, async () => {
      await isStarted;
      quizzes = [makeQuiz()];
      return HttpResponse.json(quizzes[0], { status: 201 });
    }),
  );
  await clickQuizMe();
  await userEvent.click(screen.getByRole("button", { name: "Conversation: Cells" }));
  await userEvent.click(await screen.findByText("Trees"));
  await userEvent.type(await screen.findByLabelText("Question"), "my draft");

  finishStart();

  await waitFor(() => expect(screen.queryByText("Writing a question…")).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole("button", { name: "Quiz me" })).toBeEnabled());
  expect(screen.getByRole("button", { name: "Conversation: Trees" })).toBeInTheDocument();
  expect(screen.getByLabelText("Question")).toHaveValue("my draft");
});

test("a quiz can start before there is any conversation", async () => {
  serve({ hasConversation: false });

  await clickQuizMe();

  expect(await screen.findByRole("region", { name: "Quiz" })).toBeInTheDocument();
  expect(starts).toEqual([{ model: "qwen3:4b", conversation_id: null, prompt: null }]);
});

test("not enough info shows the message and keeps the prompt", async () => {
  const refusal = "I don't have enough info to make a quiz.";
  serve({ refusal });
  await userEvent.type(await screen.findByLabelText("Question"), "quiz me on page 1");
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());

  await userEvent.click(screen.getByRole("button", { name: "Send" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(refusal);
  expect(screen.getByLabelText("Question")).toHaveValue("quiz me on page 1");
});

test("a failed reply and a failed quiz show the same single error", async () => {
  const message = "The model provider is unavailable. Try another model or try again later.";
  serve({ refusal: message });
  server.use(
    http.post(`${API_URL}/conversations/:id/messages/stream`, () => {
      const events = [
        `event: error\ndata: ${JSON.stringify({ detail: message })}\n\n`,
        'event: done\ndata: {"message_id":"m","status":"failed","citations":[]}\n\n',
      ];
      return new HttpResponse(events.join(""), { headers: { "Content-Type": "text/event-stream" } });
    }),
  );
  await userEvent.type(await screen.findByLabelText("Question"), "What is a cell?");
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));

  await clickQuizMe();

  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(screen.getAllByText(message)).toHaveLength(1);
});

test("the quiz button is off until the document is indexed", async () => {
  serve({ document: { index_status: "processing" } });
  await screen.findByLabelText("Question");
  await screen.findByRole("button", { name: "Model: Qwen" });

  expect(screen.getByRole("button", { name: "Quiz me" })).toBeDisabled();
});

test("a quiz left open is still there after a reload", async () => {
  serve();
  quizzes = [makeQuiz({ questions: [makeQuizQuestion({ status: "skipped" })] })];

  expect(await screen.findByRole("button", { name: "Next question" })).toBeInTheDocument();
});

test("running out of questions says so once the quiz is over", async () => {
  const notice = "I don't have enough info for another question.";
  serve();
  quizzes = [makeQuiz({ questions: [makeQuizQuestion({ status: "skipped" })] })];
  server.use(
    http.post(`${API_URL}/quizzes/quiz-1/questions`, () => {
      quizzes = [makeQuiz({ ended_at: "2026-12-01T11:00:00Z", summary, notice })];
      return HttpResponse.json(quizzes[0]);
    }),
  );

  await userEvent.click(await screen.findByRole("button", { name: "Next question" }));

  expect(await screen.findByLabelText("Question")).toBeInTheDocument();
  expect(screen.getByText(notice)).toBeInTheDocument();
});
