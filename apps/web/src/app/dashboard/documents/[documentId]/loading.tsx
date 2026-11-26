import { ReaderHeader } from "@/features/reader-workspace/reader-header";

export default function DocumentLoading() {
  return (
    <>
      <ReaderHeader title="Document" />
      <main id="main-content" tabIndex={-1} className="px-4 py-6 text-sm text-muted-foreground">
        <p role="status">Loading document…</p>
      </main>
    </>
  );
}
