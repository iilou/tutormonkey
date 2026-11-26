"use server";

import { revalidatePath } from "next/cache";

import { authorizeUpload, completeUpload, deleteDocument } from "@/features/library/api";
import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";

async function runLibraryAction<T>(action: (token: string) => Promise<T>) {
  const session = await getVerifiedSession({ writable: true });
  if (!session) {
    return { ok: false, error: "Your session expired. Sign in and try again." } as const;
  }
  try {
    return { ok: true, data: await action(session.accessToken) } as const;
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message } as const;
    }
    throw error;
  } finally {
    revalidatePath("/library");
    revalidatePath("/dashboard");
  }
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

function isDocumentId(documentId: unknown): documentId is string {
  return typeof documentId === "string"
    && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(documentId);
}

export async function completeUploadAction(documentId: string) {
  if (!isDocumentId(documentId)) {
    return { ok: false, error: "Invalid document ID." } as const;
  }
  return runLibraryAction((token) => completeUpload(token, documentId));
}

export async function deleteDocumentAction(documentId: string) {
  if (!isDocumentId(documentId)) {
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
