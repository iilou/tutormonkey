import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/lib/react-query";
import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";

import { downloadDocument } from "../api/download-document";
import { getContentUrlQueryOptions } from "../api/get-content-url";

const FILE_URL = "https://files.example.com/doc-1";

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
