import type { Metadata } from "next";

import { UploadForm } from "@/features/library/components/upload-form";

import { LibraryView } from "./_components/library-view";

export const metadata: Metadata = { title: "Library | TutorMonkey" };

export default function LibraryPage() {
  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="page-title">Your study library</h1>
        <UploadForm />
      </header>
      <LibraryView />
    </div>
  );
}
