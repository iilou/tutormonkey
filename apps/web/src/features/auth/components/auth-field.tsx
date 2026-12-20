import type { ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";

import { Input } from "@/components/ui/input";

export function AuthField({
  id,
  label,
  labelAction,
  type = "text",
  autoComplete,
  error,
  registration,
}: {
  id: string;
  label: string;
  labelAction?: ReactNode;
  type?: "text" | "email" | "password";
  autoComplete: string;
  error: string | undefined;
  registration: UseFormRegisterReturn;
}) {
  const errorId = `${id}-error`;
  let describedBy: string | undefined;
  if (error) {
    describedBy = errorId;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium text-fg-secondary">
          {label}
        </label>
        {labelAction}
      </div>
      <Input
        variant="form"
        id={id}
        type={type}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        {...registration}
      />
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
