import type { Metadata } from "next";

import { DocumentList } from "@/features/library/components/document-list";
import { UploadForm } from "@/features/library/components/upload-form";

export const metadata: Metadata = { title: "Library | TutorMonkey" };

export default function LibraryPage() {
  return (
    <div className="space-y-8 lg:space-y-10">
      <header className="flex flex-wrap items-start justify-between gap-4 lg:min-h-21">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.5rem]">Your library</h1>
        <UploadForm />
      </header>
      <DocumentList />
    </div>
  );
}
