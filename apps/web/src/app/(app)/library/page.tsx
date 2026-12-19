import type { Metadata } from "next";

import { UploadForm } from "@/features/library/components/upload-form";

import { LibraryView } from "./_components/library-view";

export const metadata: Metadata = { title: "Library | TutorMonkey" };

export default function LibraryPage() {
  return (
    <div className="flex flex-col gap-8 surface-dots">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="page-title">Library</h1>
        <UploadForm />
      </header>
      <LibraryView />
    </div>
  );
}
