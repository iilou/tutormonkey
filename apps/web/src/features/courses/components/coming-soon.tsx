export function ComingSoon({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex min-h-80 flex-col items-center justify-center gap-2 text-center">
      <h2 className="font-display text-xl font-light tracking-[-0.02em]">{title}</h2>
      <p className="max-w-sm text-fg-muted">{message}</p>
    </div>
  );
}
