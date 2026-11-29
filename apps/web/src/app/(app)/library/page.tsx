import type { Metadata } from "next";

import { DocumentList } from "@/features/library/components/document-list";
import { UploadForm } from "@/features/library/components/upload-form";

export const metadata: Metadata = { title: "Library | TutorMonkey" };

export default function LibraryPage() {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl tracking-[-0.02em]">Library</h1>
        <UploadForm />
      </header>
      <DocumentList />
    </div>
  );
}
