"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";

import { useCourses } from "../api/get-courses";
import { useReadableDocuments } from "../hooks/use-readable-documents";
import { courseOfDocument } from "../utils/course-of-document";
import { DocumentOption } from "./document-option";

type DocumentChoicesProps = {
  courseId?: string;
  isSelected: (documentId: string) => boolean;
  onToggle: (documentId: string) => void;
};

export function DocumentChoices({ courseId, isSelected, onToggle }: DocumentChoicesProps) {
  const { documentsQuery, readableDocuments } = useReadableDocuments();
  const coursesQuery = useCourses();
  const [search, setSearch] = useState("");
  const visibleDocuments = filterByName(readableDocuments, search);

  function otherCourseName(documentId: string) {
    const owner = courseOfDocument(coursesQuery.data ?? [], documentId);
    if (owner?.id === courseId) {
      return undefined;
    }
    return owner?.name;
  }

  if (documentsQuery.isPending) {
    return (
      <p role="status" className="text-fg-muted">
        Loading documents…
      </p>
    );
  }
  if (!documentsQuery.data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-danger">Couldn’t load your documents.</p>
        <Button variant="pill" size="sm" onClick={() => documentsQuery.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  if (readableDocuments.length === 0) {
    return (
      <p className="text-fg-muted">
        Upload documents in the{" "}
        <Link href={paths.library.getHref()} className="text-fg underline underline-offset-4">
          Library
        </Link>{" "}
        first.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <SearchField label="Search documents" variant="container" value={search} onChange={setSearch} />
      <div className="max-h-80 overflow-y-auto pr-2 [scrollbar-color:var(--border-strong)_transparent] [scrollbar-width:thin]">
        {visibleDocuments.map((document) => (
          <DocumentOption
            key={document.id}
            document={document}
            checked={isSelected(document.id)}
            otherCourseName={otherCourseName(document.id)}
            onToggle={() => onToggle(document.id)}
          />
        ))}
        {visibleDocuments.length === 0 && <p className="py-3 text-fg-muted">No matching documents.</p>}
      </div>
    </div>
  );
}

function filterByName(documents: DocumentMetadata[], search: string) {
  const query = search.trim().toLocaleLowerCase("en");
  return documents.filter((document) => document.display_name.toLocaleLowerCase("en").includes(query));
}
