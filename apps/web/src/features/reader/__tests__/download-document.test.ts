import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/lib/react-query";
import { stubCacheStorage } from "@/testing/fake-cache-storage";
import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";

import { downloadDocument } from "../api/download-document";
import { getContentUrlQueryOptions } from "../api/get-content-url";

const FILE_URL = "https://files.example.com/doc-1";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function startDownload(size = 4) {
  const queryClient = createQueryClient();
  queryClient.setQueryData(getContentUrlQueryOptions("doc-1").queryKey, FILE_URL);
  return downloadDocument({ queryClient, documentId: "doc-1", size, signal: new AbortController().signal });
}

function serveSlowFile() {
  let body: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start: (controller) => { body = controller; } });
  vi.stubGlobal("fetch", async (_url: string, { signal }: RequestInit) => {
    signal?.addEventListener("abort", () => body.error(signal.reason));
    return new Response(stream);
  });
  return { send: () => body.enqueue(new Uint8Array(1)), finish: () => body.close() };
}

test("uses a link that was already requested, and asks for a new one after a failed download", async () => {
  const askedForLink = vi.fn();
  let status = 403;
  server.use(
    http.get(`${API_URL}/documents/doc-1/content-url`, () => {
      askedForLink();
      return HttpResponse.json({ content_url: FILE_URL });
    }),
    http.get(FILE_URL, () => new HttpResponse("data", { status })),
  );
  const queryClient = createQueryClient();
  await queryClient.prefetchQuery(getContentUrlQueryOptions("doc-1"));
  const download = () =>
    downloadDocument({ queryClient, documentId: "doc-1", size: 4, signal: new AbortController().signal });

  await expect(download()).rejects.toThrow("couldn't be downloaded");
  expect(askedForLink).toHaveBeenCalledTimes(1);

  status = 200;
  expect(await download()).toHaveLength(4);
  expect(askedForLink).toHaveBeenCalledTimes(2);
});

test("downloads a file once and opens the saved copy after that", async () => {
  stubCacheStorage();
  const downloaded = vi.fn();
  server.use(
    http.get(FILE_URL, () => {
      downloaded();
      return new HttpResponse("data");
    }),
  );

  const first = await startDownload();
  const second = await startDownload();

  expect(second).toEqual(first);
  expect(downloaded).toHaveBeenCalledOnce();
});

test("never saves a file that arrived incomplete", async () => {
  stubCacheStorage();
  let content = "dat";
  server.use(http.get(FILE_URL, () => new HttpResponse(content)));

  await expect(startDownload()).rejects.toThrow("wrong size");

  content = "data";
  expect(await startDownload()).toHaveLength(4);
});

test("rejects a file larger than expected", async () => {
  server.use(http.get(FILE_URL, () => new HttpResponse("too much data")));

  await expect(startDownload()).rejects.toThrow("wrong size");
});

test("a slow download finishes as long as data keeps arriving", async () => {
  vi.useFakeTimers();
  const file = serveSlowFile();
  const download = startDownload(3);

  for (let part = 0; part < 3; part += 1) {
    await vi.advanceTimersByTimeAsync(20_000);
    file.send();
  }
  file.finish();

  expect(await download).toHaveLength(3);
});

test("a download with no data for 30 seconds fails", async () => {
  vi.useFakeTimers();
  const file = serveSlowFile();
  const failure = expect(startDownload(3)).rejects.toThrow("aborted");

  await vi.advanceTimersByTimeAsync(20_000);
  file.send();
  await vi.advanceTimersByTimeAsync(30_000);

  await failure;
});
