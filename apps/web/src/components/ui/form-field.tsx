import type { ComponentProps, ReactNode } from "react";

import { FieldError } from "@/components/ui/form-error";
import { Input, Label } from "@/components/ui/input";

type FormFieldProps = ComponentProps<"input"> & {
  id: string;
  label: string;
  labelAction?: ReactNode;
  hint?: string;
  error?: string;
};

export function FormField({ id, label, labelAction, hint, error, ...inputProps }: FormFieldProps) {
  const messageId = `${id}-message`;
  const hasMessage = Boolean(error || hint);
  let describedBy: string | undefined;
  if (hasMessage) {
    describedBy = messageId;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <Label htmlFor={id}>{label}</Label>
        {labelAction}
      </div>
      <Input id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...inputProps} />
      <FieldError id={messageId} message={error} />
      {!error && hint && (
        <p id={messageId} className="text-sm text-fg-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
