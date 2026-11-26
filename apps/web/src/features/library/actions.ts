"use server";

import { revalidatePath } from "next/cache";

import { authorizeUpload, completeUpload, deleteDocument, retryDocumentIndex } from "@/features/library/api";
import { runAuthenticatedAction } from "@/lib/api/authenticated-action";
import { ApiError } from "@/lib/api/http";
import { isUuid } from "@/lib/utils";

function runLibraryAction<T>(action: (token: string) => Promise<T>) {
  return runAuthenticatedAction(async (token) => {
    try {
      return await action(token);
    } finally {
      revalidatePath("/library");
      revalidatePath("/dashboard");
    }
  });
}

export async function authorizeUploadAction(title: string, size: number) {
  if (typeof title !== "string" || !title.trim() || title.trim().length > 255) {
    return { ok: false, error: "Use a file name between 1 and 255 characters." } as const;
  }
  if (!Number.isSafeInteger(size) || size < 1) {
    return { ok: false, error: "Choose a nonempty file." } as const;
  }
  return runLibraryAction((token) => authorizeUpload(token, title, size));
}

export async function completeUploadAction(documentId: string) {
  if (!isUuid(documentId)) {
    return { ok: false, error: "Invalid document ID." } as const;
  }
  return runLibraryAction((token) => completeUpload(token, documentId));
}

export async function retryDocumentIndexAction(documentId: string, version: number) {
  if (!isUuid(documentId) || !Number.isInteger(version) || version < 1 || version >= 2_147_483_647) {
    return { ok: false, error: "Invalid index version." } as const;
  }
  return runAuthenticatedAction((token) => retryDocumentIndex(token, documentId, version));
}

export async function deleteDocumentAction(documentId: string) {
  if (!isUuid(documentId)) {
    return { ok: false, error: "Invalid document ID." } as const;
  }
  return runLibraryAction(async (token) => {
    try {
      await deleteDocument(token, documentId);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        throw error;
      }
    }
  });
}
