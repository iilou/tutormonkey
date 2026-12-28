const CACHE_NAME = "tutormonkey-files";
const KEY_PREFIX = "/saved-files/";

export async function readSavedFile(documentId: string, size: number) {
  return withStorage(async (storage) => {
    const cache = await storage.open(CACHE_NAME);
    const saved = await cache.match(keyFor(documentId));
    if (!saved) {
      return null;
    }
    const bytes = new Uint8Array(await saved.arrayBuffer());
    if (bytes.length !== size) {
      await cache.delete(keyFor(documentId));
      return null;
    }
    return bytes;
  });
}

export async function saveFile(documentId: string, bytes: Uint8Array<ArrayBuffer>) {
  const copy = new Response(bytes);
  await withStorage(async (storage) => {
    const cache = await storage.open(CACHE_NAME);
    await cache.put(keyFor(documentId), copy);
  });
}

export async function keepOnlySavedFiles(documentIds: string[]) {
  const keptPaths = new Set(documentIds.map(keyFor));
  await withStorage(async (storage) => {
    const cache = await storage.open(CACHE_NAME);
    const saved = await cache.keys();
    const unwanted = saved.filter((request) => !keptPaths.has(new URL(request.url).pathname));
    await Promise.all(unwanted.map((request) => cache.delete(request)));
  });
}

export async function forgetSavedFiles() {
  await withStorage((storage) => storage.delete(CACHE_NAME));
}

function keyFor(documentId: string) {
  return KEY_PREFIX + documentId;
}

async function withStorage<Result>(run: (storage: CacheStorage) => Promise<Result>): Promise<Result | null> {
  if (typeof caches === "undefined") {
    return null;
  }
  try {
    return await run(caches);
  } catch {
    return null;
  }
}
