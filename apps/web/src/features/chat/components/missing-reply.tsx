import { Button } from "@/components/ui/button";

type MissingReplyProps = {
  isStopped: boolean;
  onRetry?: () => void;
};

export function MissingReply({ isStopped, onRetry }: MissingReplyProps) {
  let reason = "No reply.";
  if (isStopped) {
    reason = "Stopped.";
  }
  return (
    <p className="flex items-center gap-1 self-end text-xs text-fg-muted">
      {reason}
      {onRetry && (
        <Button variant="link" className="text-xs text-fg" onClick={onRetry}>
          Try again
        </Button>
      )}
    </p>
  );
}
