export function stubCacheStorage() {
  const stores = new Map<string, Map<string, Response>>();

  function open(name: string) {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return Promise.resolve({
      match: async (key: string) => store.get(toUrl(key))?.clone(),
      put: async (key: string, response: Response) => void store.set(toUrl(key), response),
      delete: async (key: string | { url: string }) => store.delete(toUrl(key)),
      keys: async () => [...store.keys()].map((url) => ({ url })),
    });
  }

  vi.stubGlobal("caches", { open, delete: async (name: string) => stores.delete(name) });
}

function toUrl(key: string | { url: string }) {
  return typeof key === "string" ? new URL(key, "http://localhost:3000").href : key.url;
}
