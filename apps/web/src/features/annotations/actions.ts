"use server";

import { deleteAnnotation, saveAnnotation } from "./api";
import { runAuthenticatedAction } from "@/lib/api/authenticated-action";
import { isUuid } from "@/lib/utils";

export async function saveAnnotationAction(documentId: string, messageId: string) {
  if (!isUuid(documentId) || !isUuid(messageId)) {
    return { ok: false, error: "Invalid document or message ID." } as const;
  }
  return runAuthenticatedAction((token) => saveAnnotation(documentId, messageId, token));
}

export async function deleteAnnotationAction(annotationId: string) {
  if (!isUuid(annotationId)) {
    return { ok: false, error: "Invalid annotation ID." } as const;
  }
  return runAuthenticatedAction((token) => deleteAnnotation(annotationId, token));
}
