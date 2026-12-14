"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { paths } from "@/config/paths";

import { useCourses } from "../api/get-courses";
import { sortByName } from "../utils/sort-by-name";

export function OpenFirstDocument({ courseId }: { courseId: string }) {
  const router = useRouter();
  const coursesQuery = useCourses();
  const course = coursesQuery.data?.find((candidate) => candidate.id === courseId);
  const firstDocument = sortByName(course?.documents ?? [], (document) => document.display_name)[0];
  const firstDocumentId = firstDocument?.id;

  useEffect(() => {
    if (firstDocumentId) {
      router.replace(paths.document.getHref(firstDocumentId));
    }
  }, [firstDocumentId, router]);

  if (coursesQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Couldn’t load your courses.</AlertDescription>
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => coursesQuery.refetch()}>
          Try again
        </Button>
      </Alert>
    );
  }

  const isOpening = coursesQuery.isPending || Boolean(firstDocumentId);
  if (isOpening) {
    return (
      <p role="status" className="text-fg-muted">
        Opening course…
      </p>
    );
  }

  let message = "This course has no documents yet.";
  if (!course) {
    message = "Course not found.";
  }

  return (
    <div className="flex flex-col items-start gap-4">
      <p className="text-fg-secondary">{message}</p>
      <Link href={paths.courses.getHref()} className="text-fg underline underline-offset-4">
        Back to courses
      </Link>
    </div>
  );
}
