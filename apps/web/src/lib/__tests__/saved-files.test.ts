import { stubCacheStorage } from "@/testing/fake-cache-storage";

import { forgetSavedFiles, keepOnlySavedFiles, readSavedFile, saveFile } from "../saved-files";

const BYTES = new Uint8Array([1, 2, 3, 4]);

afterEach(() => vi.unstubAllGlobals());

test("reads back a saved file", async () => {
  stubCacheStorage();
  await saveFile("doc-1", BYTES);

  expect(await readSavedFile("doc-1", 4)).toEqual(BYTES);
  expect(await readSavedFile("doc-2", 4)).toBeNull();
});

test("drops a saved file with the wrong size", async () => {
  stubCacheStorage();
  await saveFile("doc-1", BYTES);

  expect(await readSavedFile("doc-1", 5)).toBeNull();
  expect(await readSavedFile("doc-1", 4)).toBeNull();
});

test("keeps only the files still in the library", async () => {
  stubCacheStorage();
  await saveFile("doc-1", BYTES);
  await saveFile("doc-2", BYTES);

  await keepOnlySavedFiles(["doc-2"]);

  expect(await readSavedFile("doc-1", 4)).toBeNull();
  expect(await readSavedFile("doc-2", 4)).toEqual(BYTES);
});

test("forgets every file", async () => {
  stubCacheStorage();
  await saveFile("doc-1", BYTES);

  await forgetSavedFiles();

  expect(await readSavedFile("doc-1", 4)).toBeNull();
});

test("full or missing storage counts as nothing saved", async () => {
  await expect(saveFile("doc-1", BYTES)).resolves.toBeUndefined();
  expect(await readSavedFile("doc-1", 4)).toBeNull();

  vi.stubGlobal("caches", { open: () => Promise.reject(new DOMException("Full", "QuotaExceededError")) });

  await expect(saveFile("doc-1", BYTES)).resolves.toBeUndefined();
  expect(await readSavedFile("doc-1", 4)).toBeNull();
});
