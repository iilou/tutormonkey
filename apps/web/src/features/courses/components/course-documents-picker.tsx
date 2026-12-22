"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { paths } from "@/config/paths";
import type { Course, DocumentMetadata } from "@/types/api";

import { useCourses } from "../api/get-courses";
import { useLibraryDocuments } from "../api/get-library-documents";
import { useSetCourseDocuments } from "../api/set-course-documents";
import { sortByName } from "@/utils/sort-by-name";
import { courseOfDocument } from "../utils/course-of-document";
import { DocumentOption } from "./document-option";

type CourseDocumentsPickerProps = {
  course: Course;
  onClose: () => void;
};

export function CourseDocumentsPicker({ course, onClose }: CourseDocumentsPickerProps) {
  const documentsQuery = useLibraryDocuments();
  const coursesQuery = useCourses();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [choices, setChoices] = useState(() => new Map<string, boolean>());
  const setCourseDocuments = useSetCourseDocuments({ mutationConfig: { onSuccess: onClose } });

  const readableDocuments = sortByName(
    (documentsQuery.data ?? []).filter((document) => document.upload_status === "available"),
    (document) => document.display_name,
  );
  const visibleDocuments = filterByName(readableDocuments, search);
  const readableIds = new Set(readableDocuments.map((document) => document.id));
  const originalIds = course.documents.map((document) => document.id).filter((documentId) => readableIds.has(documentId));
  const candidateIds = new Set([...originalIds, ...choices.keys()]);
  const selectedIds = Array.from(candidateIds).filter((documentId) => readableIds.has(documentId) && isSelected(documentId));
  const hasChanges = !isSameSelection(selectedIds, originalIds);
  const hasDocuments = readableDocuments.length > 0;
  const canSave = hasChanges && hasDocuments && !setCourseDocuments.isPending;

  function toggle(documentId: string) {
    const next = new Map(choices);
    next.delete(documentId);
    next.set(documentId, !isSelected(documentId));
    setChoices(next);
  }

  function isSelected(documentId: string) {
    return choices.get(documentId) ?? originalIds.includes(documentId);
  }

  function clearSearch() {
    setSearch("");
    searchRef.current?.focus();
  }

  function save() {
    setCourseDocuments.mutate({ courseId: course.id, documentIds: selectedIds });
  }

  function otherCourseName(documentId: string) {
    const owner = courseOfDocument(coursesQuery.data ?? [], documentId);
    if (owner?.id === course.id) {
      return undefined;
    }
    return owner?.name;
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`${course.name} documents`}
      footer={
        <>
          <p className="mr-auto self-center text-xs text-fg-muted tabular-nums">{selectedIds.length} selected</p>
          <Button variant="secondary" size="sm" disabled={setCourseDocuments.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!canSave} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {documentsQuery.isPending && <p role="status" className="text-fg-muted">Loading documents…</p>}
        {documentsQuery.isError && (
          <div className="flex flex-col items-start gap-2">
            <p className="text-danger">Couldn’t load your documents.</p>
            <Button variant="secondary" size="sm" onClick={() => documentsQuery.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {documentsQuery.isSuccess && !hasDocuments && (
          <p className="text-fg-muted">
            Upload documents in the{" "}
            <Link href={paths.library.getHref()} className="text-fg underline underline-offset-4">
              Library
            </Link>{" "}
            first.
          </p>
        )}
        {hasDocuments && (
          <>
            <div className="relative">
              <Input
                ref={searchRef}
                type="search"
                aria-label="Search documents"
                placeholder="Search documents"
                className="rounded-full bg-transparent pr-9 pl-4 focus-visible:border-line [&::-webkit-search-cancel-button]:appearance-none"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search !== "" && (
                <IconButton label="Clear search" size="sm" className="absolute top-0.5 right-0.5" onClick={clearSearch}>
                  <X />
                </IconButton>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto border-t border-line">
              {visibleDocuments.map((document) => (
                <DocumentOption
                  key={document.id}
                  document={document}
                  checked={isSelected(document.id)}
                  otherCourseName={otherCourseName(document.id)}
                  onToggle={() => toggle(document.id)}
                />
              ))}
              {visibleDocuments.length === 0 && <p className="py-3 text-fg-muted">No matching documents.</p>}
            </div>
          </>
        )}
        {setCourseDocuments.isError && (
          <p role="alert" className="text-danger">
            Couldn’t save. Try again.
          </p>
        )}
      </div>
    </Modal>
  );
}

function filterByName(documents: DocumentMetadata[], search: string) {
  const query = search.trim().toLocaleLowerCase("en");
  return documents.filter((document) => document.display_name.toLocaleLowerCase("en").includes(query));
}

function isSameSelection(selectedIds: string[], originalIds: string[]) {
  const isSameSize = selectedIds.length === originalIds.length;
  return isSameSize && originalIds.every((documentId) => selectedIds.includes(documentId));
}
