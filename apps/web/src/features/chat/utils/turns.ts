import type { Message } from "@/types/api";

export type Turn = {
  id: string;
  question: Message | null;
  replies: Message[];
};

export function groupTurns(messages: Message[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    const current = turns.at(-1);
    if (message.role === "user") {
      turns.push({ id: message.id, question: message, replies: [] });
    } else if (current) {
      current.replies.push(message);
    } else {
      turns.push({ id: message.id, question: null, replies: [message] });
    }
  }
  return turns;
}

export function canRetryTurn(turn: Turn) {
  const hasQuiz = turn.replies.some((reply) => reply.has_quiz);
  return turn.question !== null && turn.replies.length <= 1 && !hasQuiz;
}
