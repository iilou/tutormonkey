import type { UseFormRegisterReturn } from "react-hook-form";

import { FieldError } from "@/components/ui/form-error";
import { Input, Label } from "@/components/ui/input";

export function ProfileField({
  id,
  label,
  type = "text",
  autoComplete,
  hint,
  error,
  registration,
}: {
  id: string;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete: string;
  hint?: string;
  error: string | undefined;
  registration: UseFormRegisterReturn;
}) {
  const messageId = `${id}-message`;
  const hasMessage = Boolean(error || hint);
  let describedBy: string | undefined;
  if (hasMessage) {
    describedBy = messageId;
  }

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="text-xs font-medium">
        {label}
      </Label>
      <Input
        id={id}
        type={type}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        {...registration}
      />
      <FieldError id={messageId} message={error} />
      {!error && hint && (
        <p id={messageId} className="text-sm text-fg-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
