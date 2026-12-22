type ComposerMessagesProps = {
  error?: string;
  contextError?: string | null;
  notices: string[];
};

export function ComposerMessages({ error, contextError, notices }: ComposerMessagesProps) {
  return (
    <>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {contextError && (
        <p role="alert" className="text-xs text-danger">
          {contextError}
        </p>
      )}
      {notices.filter(Boolean).map((notice) => (
        <p key={notice} role="status" className="text-xs text-fg-muted">
          {notice}
        </p>
      ))}
    </>
  );
}
