"use client";

import { useFormStatus } from "react-dom";

export function AuthSubmitButton({
  label,
  pendingLabel,
  secondary = false,
}: {
  label: string;
  pendingLabel: string;
  secondary?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={secondary ? "button button-secondary" : "button button-primary"}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}
