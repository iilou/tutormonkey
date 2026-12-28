import { http, HttpResponse } from "msw";

import { readSavedFile, saveFile } from "@/lib/saved-files";
import { stubCacheStorage } from "@/testing/fake-cache-storage";
import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";

import { getDocuments } from "../api/get-documents";

afterEach(() => vi.unstubAllGlobals());

test("loading the library drops saved files of documents that are gone", async () => {
  stubCacheStorage();
  await saveFile("doc-1", new Uint8Array(4));
  await saveFile("deleted-doc", new Uint8Array(4));
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument()])));

  await getDocuments();

  await vi.waitFor(async () => expect(await readSavedFile("deleted-doc", 4)).toBeNull());
  expect(await readSavedFile("doc-1", 4)).toHaveLength(4);
});

test("a failed library load keeps saved files", async () => {
  stubCacheStorage();
  await saveFile("doc-1", new Uint8Array(4));
  server.use(http.get(`${API_URL}/documents`, () => new HttpResponse(null, { status: 500 })));

  await expect(getDocuments()).rejects.toThrow();

  expect(await readSavedFile("doc-1", 4)).toHaveLength(4);
});
