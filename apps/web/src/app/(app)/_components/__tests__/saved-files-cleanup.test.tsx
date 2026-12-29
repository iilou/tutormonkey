import { http, HttpResponse } from "msw";

import { useLibraryDocuments } from "@/features/courses/api/get-library-documents";
import { useDocuments } from "@/features/library/api/get-documents";
import { readSavedFile, saveFile } from "@/lib/saved-files";
import { stubCacheStorage } from "@/testing/fake-cache-storage";
import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { SavedFilesCleanup } from "../saved-files-cleanup";

function LibraryPage() {
  return useDocuments().status;
}

function CoursePage() {
  return useLibraryDocuments().status;
}

beforeEach(async () => {
  stubCacheStorage();
  await saveFile("doc-1", new Uint8Array(4));
  await saveFile("deleted-doc", new Uint8Array(4));
});

afterEach(() => vi.unstubAllGlobals());

test.each([
  ["library", LibraryPage],
  ["course", CoursePage],
])("the %s page drops saved files of documents that are gone", async (_, Page) => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument()])));

  renderWithQueryClient(
    <>
      <SavedFilesCleanup />
      <Page />
    </>,
  );

  await vi.waitFor(async () => expect(await readSavedFile("deleted-doc", 4)).toBeNull());
  expect(await readSavedFile("doc-1", 4)).toHaveLength(4);
});

test("a failed load keeps saved files", async () => {
  server.use(http.get(`${API_URL}/documents`, () => new HttpResponse(null, { status: 500 })));

  const { findByText } = renderWithQueryClient(
    <>
      <SavedFilesCleanup />
      <LibraryPage />
    </>,
  );

  await findByText("error");
  expect(await readSavedFile("deleted-doc", 4)).toHaveLength(4);
});
