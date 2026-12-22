export type QuizRequest = {
  prompt: string | null;
  model: string;
};

const QUIZ_COMMAND = /^\s*quiz me\b/i;

export function isQuizCommand(question: string) {
  return QUIZ_COMMAND.test(question);
}
