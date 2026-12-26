import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { type ComponentProps, useState } from "react";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ChatPanel, type ChatReader } from "../components/chat-panel";
import { useActiveConversation } from "../hooks/use-active-conversation";

type PanelProps = ComponentProps<typeof ChatPanel>;

const reader: ChatReader = { selections: [], currentPassage: null, page: 1, fileType: "pdf", onRemoveSelection: () => {} };
const conversation = {
  id: "conversation-1",
  title: "Cells",
  created_at: "2026-12-01T10:00:00Z",
  last_activity_at: "2026-12-01T10:00:00Z",
};

let sentQuestions: string[] = [];

function serve(conversations = [conversation]) {
  sentQuestions = [];
  server.use(
    http.get(`${API_URL}/conversations`, () => HttpResponse.json(conversations)),
    http.get(`${API_URL}/models`, () =>
      HttpResponse.json([
        { id: "qwen3:4b", label: "Qwen", provider: "ollama", tier: "free", cost_level: "free", is_local: true },
      ]),
    ),
    http.get(`${API_URL}/conversations/:conversationId/messages`, () => HttpResponse.json([])),
    http.post(`${API_URL}/conversations/:conversationId/messages/stream`, async ({ request }) => {
      const body = (await request.json()) as { question: string };
      sentQuestions.push(body.question);
      return new HttpResponse('event: done\ndata: {"message_id":"m","status":"completed","citations":[]}\n\n', {
        headers: { "Content-Type": "text/event-stream" },
      });
    }),
  );
}

function Panel(props: Partial<PanelProps>) {
  const active = useActiveConversation(null);
  return (
    <ChatPanel
      documentId="doc-1"
      conversation={active}
      scopeCourses={[]}
      reader={reader}
      renderMessageAction={() => null}
      {...props}
    />
  );
}

async function ask(text: string) {
  await userEvent.type(await screen.findByLabelText("Question"), text);
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
}

test("the quiz button starts a quiz with no prompt", async () => {
  serve();
  const onStartQuiz = vi.fn().mockResolvedValue(true);
  renderWithQueryClient(<Panel canStartQuiz onStartQuiz={onStartQuiz} />);
  await screen.findByLabelText("Question");

  await userEvent.click(screen.getByRole("button", { name: "Quiz me" }));

  expect(onStartQuiz).toHaveBeenCalledExactlyOnceWith({ prompt: null, model: "qwen3:4b" });
});

test("the quiz button is off when a quiz can't start", async () => {
  serve();
  renderWithQueryClient(<Panel canStartQuiz={false} onStartQuiz={vi.fn()} />);
  await screen.findByLabelText("Question");

  expect(screen.getByRole("button", { name: "Quiz me" })).toBeDisabled();
});

test("there is no quiz button without a way to start one", async () => {
  serve();
  renderWithQueryClient(<Panel />);
  await screen.findByLabelText("Question");

  expect(screen.queryByRole("button", { name: "Quiz me" })).not.toBeInTheDocument();
});

test.each(["quiz me", "Quiz me on pages 4-9"])("%s starts a quiz, not a reply", async (text) => {
  serve();
  const onStartQuiz = vi.fn().mockResolvedValue(true);
  renderWithQueryClient(<Panel canStartQuiz onStartQuiz={onStartQuiz} />);

  await ask(text);

  expect(onStartQuiz).toHaveBeenCalledExactlyOnceWith({ prompt: text, model: "qwen3:4b" });
  await waitFor(() => expect(screen.getByLabelText("Question")).toHaveValue(""));
  expect(sentQuestions).toEqual([]);
});

test.each(["Can you quiz me?", "quiz means what?", "quiz mean values"])("%s goes to chat", async (text) => {
  serve();
  const onStartQuiz = vi.fn();
  renderWithQueryClient(<Panel canStartQuiz onStartQuiz={onStartQuiz} />);

  await ask(text);

  await waitFor(() => expect(sentQuestions).toEqual([text]));
  expect(onStartQuiz).not.toHaveBeenCalled();
});

test("a refused quiz keeps the typed prompt", async () => {
  serve();
  const onStartQuiz = vi.fn().mockResolvedValue(false);
  renderWithQueryClient(<Panel canStartQuiz onStartQuiz={onStartQuiz} />);

  await ask("quiz me on cells");

  await waitFor(() => expect(onStartQuiz).toHaveBeenCalled());
  expect(screen.getByLabelText("Question")).toHaveValue("quiz me on cells");
});

test("the quiz button and notice work before any conversation exists", async () => {
  serve([]);
  const onStartQuiz = vi.fn().mockResolvedValue(true);
  renderWithQueryClient(<Panel canStartQuiz onStartQuiz={onStartQuiz} composerNotice="Not enough info." />);
  await screen.findByText("No conversations yet.");
  await screen.findByRole("button", { name: "Model: Qwen" });

  await userEvent.click(screen.getByRole("button", { name: "Quiz me" }));

  expect(onStartQuiz).toHaveBeenCalledExactlyOnceWith({ prompt: null, model: "qwen3:4b" });
  expect(screen.getByText("Not enough info.")).toBeInTheDocument();
});

test("the notice shows above the question box", async () => {
  serve();
  renderWithQueryClient(<Panel composerNotice="Writing a question…" />);
  await screen.findByLabelText("Question");

  expect(screen.getByText("Writing a question…")).toHaveRole("status");
});

test("a custom composer replaces the question box and gets the model picker", async () => {
  serve();
  renderWithQueryClient(
    <Panel
      renderComposer={({ model, modelControl }) => (
        <div>
          Quiz with {model?.id} {modelControl}
        </div>
      )}
    />,
  );

  expect(await screen.findByText(/Quiz with qwen3:4b/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Model: Qwen" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Question")).not.toBeInTheDocument();
});

test("the question box can still be focused after a custom composer goes away", async () => {
  serve();
  const focusRequests = [0, 1, 1, 2];
  function Switcher() {
    const [step, setStep] = useState(0);
    const isQuizzing = step < 2;
    return (
      <>
        <button onClick={() => setStep(step + 1)}>step</button>
        <Panel
          questionFocusRequest={focusRequests[step]}
          renderComposer={isQuizzing ? () => <p>Quiz</p> : undefined}
        />
      </>
    );
  }
  renderWithQueryClient(<Switcher />);
  await screen.findByText("Quiz");

  await userEvent.click(screen.getByRole("button", { name: "step" }));
  await userEvent.click(screen.getByRole("button", { name: "step" }));
  expect(await screen.findByLabelText("Question")).not.toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "step" }));

  expect(screen.getByLabelText("Question")).toHaveFocus();
});
