import { Alert, AlertDescription } from "@/components/ui/alert";

import type { AuthResult } from "../schemas";

export function AuthResultAlert({ result }: { result: AuthResult }) {
  if (result.error) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertDescription>{result.error}</AlertDescription>
      </Alert>
    );
  }
  if (result.notice) {
    return (
      <Alert variant="success">
        <AlertDescription>{result.notice}</AlertDescription>
      </Alert>
    );
  }
  return null;
}
