import { Alert, AlertDescription } from "@/components/ui/alert";
import { FormError } from "@/components/ui/form-error";

import type { AuthResult } from "../schemas";

export function AuthResultAlert({ result }: { result: AuthResult }) {
  if (result.error) {
    return <FormError message={result.error} />;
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
