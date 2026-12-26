import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

type LoadErrorProps = {
  message: string;
  onRetry: () => unknown;
  className?: string;
};

export function LoadError({ message, onRetry, className }: LoadErrorProps) {
  return (
    <Alert
      variant="destructive"
      role="alert"
      className={cn("flex flex-wrap items-center justify-between gap-2", className)}
    >
      <AlertDescription>{message}</AlertDescription>
      <Button variant="secondary" size="sm" onClick={() => void onRetry()}>
        Try again
      </Button>
    </Alert>
  );
}
