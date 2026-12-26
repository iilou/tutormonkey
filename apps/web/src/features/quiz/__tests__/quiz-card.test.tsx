import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import { API_URL, makeQuiz, makeQuizQuestion } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { ChatModel, Citation, Quiz, QuizQuestion } from "@/types/api";

import { useQuizzes } from "../api/get-quizzes";
import { QuizCard } from "../components/quiz-card";

const model: ChatModel = {
  id: "qwen3:4b",
  label: "Qwen",
  provider: "ollama",
  tier: "free",
  cost_level: "free",
  is_local: true,
};
const QUESTION_URL = `${API_URL}/quizzes/quiz-1/questions`;

function citation(page: number): Citation {
  return {
    source_id: "S1",
    document_id: "doc-1",
    display_name: "Biology notes.pdf",
    location: { kind: "pdf", page },
    available: true,
  };
}

const shortQuestion = makeQuizQuestion({
  kind: "short_answer",
  question: "Why does a split keep a B-tree balanced?",
  options: [],
});
const wrongChoice = makeQuizQuestion({
  status: "answered",
  answer: "C",
  verdict: "incorrect",
  result: {
    correct_option_id: "B",
    explanation: "The middle key goes to the parent.",
    citation: citation(412),
    key_points: [],
    incorrect_claims: [],
  },
});
const partialAnswer: QuizQuestion = {
  ...shortQuestion,
  status: "answered",
  answer: "Splits keep it even",
  verdict: "partial",
  result: {
    correct_option_id: null,
    explanation: null,
    citation: null,
    key_points: [
      {
        id: "K1",
        text: "Splits keep the tree balanced",
        mark: "full",
        answer_phrase: "keep it even",
        note: null,
        citation: citation(412),
      },
      {
        id: "K2",
        text: "The middle key moves up",
        mark: "missing",
        answer_phrase: null,
        note: "You didn't say which key moves.",
        citation: citation(413),
      },
    ],
    incorrect_claims: [
      { claim: "leaves can differ in depth.", correction: "All leaves are at the same depth.", citation: citation(414) },
    ],
  },
};

let current: Quiz;
let sent: { url: string; body: unknown }[];

function LiveCard({ onSpent }: { onSpent: () => void }) {
  const quizzesQuery = useQuizzes({ conversationId: "conv-1" });
  const quiz = quizzesQuery.data?.[0];
  if (!quiz) {
    return <p>No quiz</p>;
  }
  return <QuizCard quiz={quiz} model={model} currentDocumentId="doc-1" onSpent={onSpent} />;
}

function renderQuiz(question: QuizQuestion, reply: (url: string) => QuizQuestion[] | Response | null) {
  current = makeQuiz({ questions: [question] });
  sent = [];
  async function handle({ request }: { request: Request }) {
    const url = request.url.replace(`${API_URL}/quizzes/quiz-1`, "");
    const text = await request.text();
    sent.push({ url, body: text ? JSON.parse(text) : null });
    const result = reply(url);
    if (result instanceof Response) {
      return result;
    }
    if (result) {
      current = { ...current, questions: result };
    }
    return HttpResponse.json(current);
  }
  server.use(
    http.get(`${API_URL}/conversations/conv-1/quizzes`, () => HttpResponse.json([current])),
    http.post(`${API_URL}/quizzes/quiz-1/*`, handle),
  );
  const onSpent = vi.fn();
  renderWithQueryClient(<LiveCard onSpent={onSpent} />);
  return { onSpent };
}

test("submit is off until an option is chosen, and the answer is sent with the selected model", async () => {
  const { onSpent } = renderQuiz(makeQuizQuestion(), () => [wrongChoice]);
  const submit = await screen.findByRole("button", { name: "Submit" });
  expect(submit).toBeDisabled();
  expect(screen.getByText("Quiz: whole book")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("radio", { name: "C. It stays" }));
  await userEvent.click(submit);

  expect(await screen.findByRole("button", { name: "Next question" })).toBeInTheDocument();
  expect(sent).toEqual([{ url: "/questions/question-1/answer", body: { model: "qwen3:4b", answer: "C" } }]);
  expect(onSpent).toHaveBeenCalled();
});

test("a wrong choice marks the right option in words and links its page", async () => {
  renderQuiz(wrongChoice, () => null);

  expect(await screen.findByText("Incorrect")).toBeInTheDocument();
  const options = screen.getAllByRole("listitem");
  expect(options[1]).toHaveTextContent("It moves upRight answer");
  expect(options[2]).toHaveTextContent("It staysYour answer");
  expect(screen.getByText("The middle key goes to the parent.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /P412/ })).toHaveAttribute("href", expect.stringContaining("conversation=conv-1"));
});

test("a short answer shows each mark, quote, note and correction", async () => {
  renderQuiz(partialAnswer, () => null);

  const [first, second] = within(await screen.findByRole("list", { name: "Key points" })).getAllByRole("listitem");
  expect(first).toHaveTextContent("Full");
  expect(first).toHaveTextContent("“keep it even”");
  expect(second).toHaveTextContent("Missing");
  expect(second).toHaveTextContent("You didn't say which key moves.");
  expect(within(second).getByRole("link", { name: /P413/ })).toBeInTheDocument();
  expect(screen.getByText("Incorrect: leaves can differ in depth.")).toBeInTheDocument();
  expect(screen.getByText(/^All leaves are at the same depth/)).toBeInTheDocument();
});

test("the result is announced, and the answer box is described by its question", async () => {
  renderQuiz(shortQuestion, () => [partialAnswer]);
  const answerBox = await screen.findByLabelText("Your answer");
  expect(answerBox).toHaveAccessibleDescription(shortQuestion.question);

  await userEvent.type(answerBox, "Because");
  await userEvent.click(screen.getByRole("button", { name: "Submit" }));

  await screen.findByRole("button", { name: "Next question" });
  expect(screen.getByRole("status")).toHaveTextContent("Result: Partial");
});

test("a typed answer is trimmed and sent", async () => {
  renderQuiz(shortQuestion, () => [partialAnswer]);

  await userEvent.type(await screen.findByLabelText("Your answer"), "  Splits keep it even ");
  await userEvent.click(screen.getByRole("button", { name: "Submit" }));

  await screen.findByText("Splits keep the tree balanced");
  expect(sent[0].body).toEqual({ model: "qwen3:4b", answer: "Splits keep it even" });
});

test("I don't know sends null", async () => {
  renderQuiz(shortQuestion, () => [{ ...partialAnswer, status: "unknown", answer: null }]);

  await userEvent.click(await screen.findByRole("button", { name: "I don’t know" }));

  await screen.findByRole("button", { name: "Next question" });
  expect(sent[0].body).toEqual({ model: "qwen3:4b", answer: null });
});

test("skip closes the question and asks for another", async () => {
  const skipped = makeQuizQuestion({ status: "skipped" });
  const next = makeQuizQuestion({ id: "question-2", position: 1, question: "What is a leaf?" });
  renderQuiz(makeQuizQuestion(), (url) => {
    if (url.endsWith("/skip")) {
      current = { ...current, questions: [skipped] };
      return new Response(null, { status: 204 });
    }
    return [skipped, next];
  });

  await userEvent.click(await screen.findByRole("button", { name: "Skip" }));

  expect(await screen.findByText("What is a leaf?")).toBeInTheDocument();
  expect(screen.getByText("2 of 2")).toBeInTheDocument();
  expect(sent.map((call) => call.url)).toEqual(["/questions/question-1/skip", "/questions"]);
});

test("a choice does not carry over to the next question", async () => {
  const next = makeQuizQuestion({ id: "question-2", position: 1, question: "What is a leaf?" });
  renderQuiz(wrongChoice, () => [wrongChoice, next]);

  await userEvent.click(await screen.findByRole("button", { name: "Next question" }));

  await screen.findByText("What is a leaf?");
  for (const option of screen.getAllByRole("radio")) {
    expect(option).not.toBeChecked();
  }
});

test("a failed check keeps the typed answer and shows the error", async () => {
  const detail = "Your answer couldn't be checked. Try again.";
  renderQuiz(shortQuestion, () => HttpResponse.json({ detail }, { status: 503 }));

  await userEvent.type(await screen.findByLabelText("Your answer"), "Because");
  await userEvent.click(screen.getByRole("button", { name: "Submit" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(detail);
  expect(screen.getByLabelText("Your answer")).toHaveValue("Because");
  expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
});

test("the controls are off while an answer is checked", async () => {
  renderQuiz(shortQuestion, () => null);
  server.use(
    http.post(`${QUESTION_URL}/question-1/answer`, async () => {
      await delay(200);
      return HttpResponse.json(partialAnswer);
    }),
  );

  await userEvent.type(await screen.findByLabelText("Your answer"), "Because");
  await userEvent.click(screen.getByRole("button", { name: "Submit" }));

  expect(screen.getByText("Checking your answer…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Skip" })).toBeDisabled();
});

test("running out of questions says so and stops offering more", async () => {
  const notice = "I don't have enough info for another question.";
  renderQuiz(wrongChoice, () => {
    current = { ...current, exhausted_at: "2026-12-01T11:00:00Z", notice };
    return null;
  });

  await userEvent.click(await screen.findByRole("button", { name: "Next question" }));

  expect(await screen.findByText(notice)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Next question" })).not.toBeInTheDocument();
  expect(screen.getByText("The middle key goes to the parent.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("region", { name: "Quiz" })).toHaveFocus());
});

test("a draft survives a look back at an earlier question", async () => {
  renderQuiz(wrongChoice, () => null);
  current = { ...current, questions: [wrongChoice, { ...shortQuestion, id: "question-2", position: 1 }] };
  await userEvent.type(await screen.findByLabelText("Your answer"), "Because it");

  await userEvent.click(screen.getByRole("button", { name: "Previous question" }));
  expect(screen.getByText("The middle key goes to the parent.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Next question" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Following question" }));

  expect(screen.getByLabelText("Your answer")).toHaveValue("Because it");
});

test("the score is there from the first answer, and opens to what was missed", async () => {
  renderQuiz(wrongChoice, () => null);
  current = {
    ...current,
    summary: { correct: 1, partial: 0, incorrect: 1, missed: [{ text: "It moves up", citation: citation(77) }] },
  };

  expect(await screen.findByText("1 correct · 0 partial · 1 incorrect")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /P77/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "What you missed" }));

  expect(screen.getByRole("link", { name: /P77/ })).toBeInTheDocument();
});

test("focus moves on to the next control", async () => {
  renderQuiz(wrongChoice, () => [wrongChoice, { ...shortQuestion, id: "question-2", position: 1 }]);
  await userEvent.click(await screen.findByRole("button", { name: "Next question" }));

  expect(await screen.findByLabelText("Your answer")).toHaveFocus();
});

test("a card that opens on its own leaves focus alone", async () => {
  renderQuiz(shortQuestion, () => null);

  expect(await screen.findByLabelText("Your answer")).not.toHaveFocus();
});

test("a quiz on another document names it", async () => {
  renderQuiz(makeQuizQuestion(), () => null);
  current = { ...current, document_id: "doc-2", document_name: "Trees.pdf" };

  expect(await screen.findByText("Quiz: whole book · Trees.pdf")).toBeInTheDocument();
});
