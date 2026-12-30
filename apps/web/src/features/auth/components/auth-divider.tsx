export function AuthDivider() {
  return (
    <div className="flex items-center gap-3 text-sm text-fg-secondary">
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
      or
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
    </div>
  );
}
