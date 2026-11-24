import { expect, test } from "@playwright/test";

import { fetchBrowserApi } from "@/lib/api/client";

test("the browser client uses same-origin cookies and surfaces the API error contract", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    expect(input).toBe("/api/documents/example");
    expect(init?.credentials).toBe("same-origin");
    expect(init?.cache).toBe("no-store");
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
    return Response.json({ code: "not_found", detail: "Document not found" }, { status: 404 });
  };

  try {
    await expect(fetchBrowserApi("/api/documents/example", {
      headers: { Authorization: "Bearer browser-supplied" },
    })).rejects.toMatchObject({
      name: "ApiError",
      code: "not_found",
      status: 404,
      message: "Document not found",
    });
    expect(() => fetchBrowserApi("/api/../dashboard")).toThrow(TypeError);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
