import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { makeQuiz, makeQuizQuestion } from "@/testing/mocks/handlers";
import type { Citation, Quiz } from "@/types/api";

import { QuizSummaryCard } from "../components/quiz-summary-card";

const citation: Citation = {
  source_id: "S1",
  document_id: "doc-1",
  display_name: "Biology notes.pdf",
  location: { kind: "pdf", page: 412 },
  available: true,
};

function makeEndedQuiz(changes: Partial<Quiz> = {}) {
  return makeQuiz({
    ended_at: "2026-12-01T11:00:00Z",
    questions: [
      makeQuizQuestion({
        status: "answered",
        answer: "C",
        verdict: "incorrect",
        result: { correct_option_id: "B", explanation: "Up.", citation, key_points: [], incorrect_claims: [] },
      }),
      makeQuizQuestion({ id: "question-2", position: 1, question: "What is a leaf?", status: "skipped" }),
      makeQuizQuestion({ id: "question-3", position: 2, question: "What is a root?" }),
    ],
    summary: { correct: 0, partial: 0, incorrect: 1, missed: [{ text: "It moves up", citation }] },
    ...changes,
  });
}

test("shows counts and missed points, and opens to the question list", async () => {
  render(<QuizSummaryCard quiz={makeEndedQuiz()} currentDocumentId="doc-1" />);

  expect(screen.getByText("0 correct · 0 partial · 1 incorrect")).toBeInTheDocument();
  expect(screen.getByText("It moves up")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /P412/ })).toBeInTheDocument();
  expect(screen.queryByText("What is a leaf?")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Show questions" }));

  expect(screen.getByText("What is a leaf?")).toBeInTheDocument();
  expect(screen.getByText("Skipped")).toBeInTheDocument();
  expect(screen.getByText("Not answered")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Hide questions" })).toHaveAttribute("aria-expanded", "true");
});

test("says when nothing was answered", () => {
  const summary = { correct: 0, partial: 0, incorrect: 0, missed: [] };

  render(<QuizSummaryCard quiz={makeEndedQuiz({ summary })} currentDocumentId="doc-1" />);

  expect(screen.getByText("No questions answered")).toBeInTheDocument();
  expect(screen.queryByText("What you missed")).not.toBeInTheDocument();
});
