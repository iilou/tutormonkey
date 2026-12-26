import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

type FormActionsProps = {
  submitLabel: string;
  onCancel: () => void;
  onSubmit?: () => void;
  formId?: string;
  isSubmitDisabled?: boolean;
  isCancelDisabled?: boolean;
  note?: ReactNode;
};

export function FormActions({
  submitLabel,
  onCancel,
  onSubmit,
  formId,
  isSubmitDisabled = false,
  isCancelDisabled = false,
  note,
}: FormActionsProps) {
  let submitType: "button" | "submit" = "submit";
  if (onSubmit) {
    submitType = "button";
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {note && <p className="mr-auto text-xs text-fg-muted tabular-nums">{note}</p>}
      <Button disabled={isCancelDisabled} onClick={onCancel}>
        Cancel
      </Button>
      <Button type={submitType} form={formId} variant="primary" disabled={isSubmitDisabled} onClick={onSubmit}>
        {submitLabel}
      </Button>
    </div>
  );
}
