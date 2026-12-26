import { EmptyState } from "@/components/ui/empty-state";
import { MarkdownContent } from "@/components/ui/markdown-content";
import type { Message } from "@/types/api";

import type { LiveReply } from "../hooks/use-chat-stream";
import { canRetryTurn, groupTurns, type Turn } from "../utils/turns";
import { AssistantMeta } from "./assistant-meta";
import { ChatReply, type ReplyContext } from "./chat-reply";
import { ChatTurn, LIVE_TURN_ID } from "./chat-turn";
import { MissingReply } from "./missing-reply";
import { QuestionBubble } from "./question-bubble";

type MessageListProps = ReplyContext & {
  messages: Message[];
  liveReply: LiveReply | null;
  isSettling?: boolean;
  onRetry?: (question: Message) => void;
};

export function MessageList({ messages, liveReply, isSettling = false, onRetry, ...replyContext }: MessageListProps) {
  if (messages.length === 0 && !liveReply) {
    return <EmptyState size="panel" title="No messages yet" message="Ask a question about this document." />;
  }
  const turns = groupTurns(messages);
  const newestTurn = turns.at(-1);
  const isBusy = liveReply !== null || isSettling;

  function retryFor(turn: Turn) {
    const { question } = turn;
    if (!onRetry || !question || isBusy || turn !== newestTurn || !canRetryTurn(turn)) {
      return undefined;
    }
    return () => onRetry(question);
  }

  return (
    <ol role="list" aria-label="Chat history" className="flex flex-col text-sm">
      {turns.map((turn) => {
        const isRetrying = turn.question !== null && liveReply?.questionId === turn.question.id;
        const isWaiting = isBusy && turn === newestTurn;
        const isMissingReply = turn.replies.length === 0 && !isWaiting;
        const onRetryTurn = retryFor(turn);
        return (
          <ChatTurn key={turn.id} id={turn.id}>
            {turn.question && <QuestionBubble content={turn.question.content} />}
            {isRetrying && <LiveAnswer content={liveReply.content} />}
            {!isRetrying &&
              turn.replies.map((reply) => (
                <ChatReply key={reply.id} message={reply} onRetry={onRetryTurn} {...replyContext} />
              ))}
            {isMissingReply && <MissingReply isStopped={false} onRetry={onRetryTurn} />}
          </ChatTurn>
        );
      })}
      {liveReply && !liveReply.questionId && (
        <ChatTurn id={LIVE_TURN_ID}>
          <QuestionBubble content={liveReply.question} />
          <LiveAnswer content={liveReply.content} />
        </ChatTurn>
      )}
    </ol>
  );
}

function LiveAnswer({ content }: { content: string }) {
  return (
    <div className="flex flex-col gap-2">
      <AssistantMeta model={null} status="In progress" />
      <MarkdownContent content={content} />
    </div>
  );
}
