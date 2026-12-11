import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { UploadForm } from "../components/upload-form";

const STORAGE_URL = "http://storage.test/upload";
const INPUT_LABEL = "Choose up to 10 PDF, text or PowerPoint files";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "PUT",
  "Access-Control-Allow-Headers": "*",
};

function mockUploadEndpoints(storageStatus: number) {
  const startedTitles: string[] = [];
  let completedCount = 0;
  server.use(
    http.post(`${API_URL}/documents/uploads`, async ({ request }) => {
      const body = (await request.json()) as { title: string };
      startedTitles.push(body.title);
      return HttpResponse.json({ document_id: "doc-1", upload_url: STORAGE_URL, headers: {} });
    }),
    http.options(STORAGE_URL, () => new HttpResponse(null, { status: 204, headers: corsHeaders })),
    http.put(STORAGE_URL, () => new HttpResponse(null, { status: storageStatus, headers: corsHeaders })),
    http.post(`${API_URL}/documents/doc-1/complete`, () => {
      completedCount += 1;
      return HttpResponse.json(makeDocument());
    }),
  );
  return {
    startedTitles,
    completedCount: () => completedCount,
  };
}

function makeFile(name: string) {
  return new File(["hello"], name, { type: "text/plain" });
}

function makeFileOfSize(name: string, size: number) {
  const file = makeFile(name);
  Object.defineProperty(file, "size", { value: size });
  return file;
}

test("uploads a file as soon as it is chosen", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), makeFile("Notes.txt"));

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(1));
  expect(await screen.findByRole("button", { name: "Upload documents" })).toBeEnabled();
});

test("uploads every chosen file one after another", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const files = [makeFile("Lecture 1.txt"), makeFile("Lecture 2.txt"), makeFile("Lecture 3.txt")];

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(3));
  expect(uploads.startedTitles).toEqual(["Lecture 1.txt", "Lecture 2.txt", "Lecture 3.txt"]);
  expect(await screen.findByRole("button", { name: "Upload documents" })).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("rejects more than 10 files without uploading any", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const files = Array.from({ length: 11 }, (_, index) => makeFile(`Lecture ${index + 1}.txt`));

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  expect(await screen.findByRole("alert")).toHaveTextContent("Choose at most 10 files at a time.");
  expect(uploads.startedTitles).toEqual([]);
});

test("skips a file over the size limit and uploads the rest", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const tooLarge = makeFileOfSize("Huge.pdf", 25 * 1024 * 1024 + 1);
  const files = [makeFile("Lecture 1.txt"), tooLarge, makeFile("Lecture 2.txt")];

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(2));
  expect(uploads.startedTitles).toEqual(["Lecture 1.txt", "Lecture 2.txt"]);
  expect(screen.getByRole("alert")).toHaveTextContent("Huge.pdf: Files can be at most 25 MB.");
});

test("shows an error when the upload fails", async () => {
  mockUploadEndpoints(500);
  renderWithQueryClient(<UploadForm />);

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), makeFile("Notes.txt"));

  expect(await screen.findByRole("alert")).toHaveTextContent("Notes.txt: The upload was interrupted. Try again.");
});

test("keeps uploading the other files when one fails", async () => {
  const uploads = mockUploadEndpoints(200);
  server.use(
    http.put(STORAGE_URL, async ({ request }) => {
      const isBrokenFile = (await request.text()) === "broken";
      const status = isBrokenFile ? 500 : 200;
      return new HttpResponse(null, { status, headers: corsHeaders });
    }),
  );
  renderWithQueryClient(<UploadForm />);
  const broken = new File(["broken"], "Broken.txt", { type: "text/plain" });
  const files = [broken, makeFile("Lecture 1.txt")];

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(1));
  expect(screen.getByRole("alert")).toHaveTextContent("Broken.txt: The upload was interrupted. Try again.");
});
