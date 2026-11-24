import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Library | TutorMonkey",
};

export default function DashboardPage() {
  return (
    <div className="space-y-2">
      <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
      <p className="text-muted-foreground">Document uploads aren’t available yet.</p>
    </div>
  );
}
