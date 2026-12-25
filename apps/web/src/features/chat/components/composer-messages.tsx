import { FormError } from "@/components/ui/form-error";

type ComposerMessagesProps = {
  contextError?: string | null;
  notices: string[];
};

export function ComposerMessages({ contextError, notices }: ComposerMessagesProps) {
  return (
    <>
      <FormError message={contextError} />
      {notices.filter(Boolean).map((notice) => (
        <p key={notice} role="status" className="text-xs text-fg-muted">
          {notice}
        </p>
      ))}
    </>
  );
}
