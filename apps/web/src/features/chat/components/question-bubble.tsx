import { cn } from "@/utils/cn";

export const questionBubble = "max-w-[85%] rounded-control bg-surface-subtle px-3 py-2";

export function QuestionBubble({ content }: { content: string }) {
  return (
    <div data-turn-question className={cn(questionBubble, "self-end")}>
      <span className="sr-only">You</span>
      <p className="leading-relaxed wrap-anywhere whitespace-pre-wrap text-fg-secondary">{content}</p>
    </div>
  );
}
