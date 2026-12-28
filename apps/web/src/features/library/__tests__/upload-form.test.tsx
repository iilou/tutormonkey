import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { MAX_FILE_BYTES, MAX_FILE_MEGABYTES, MAX_FILES, UploadForm } from "../components/upload-form";

const STORAGE_URL = "http://storage.test/upload";
const INPUT_LABEL = `Choose up to ${MAX_FILES} PDF or PowerPoint files`;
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
      return HttpResponse.json({ document_id: "doc-1", course_id: "course-1", upload_url: STORAGE_URL, headers: {} });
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
  return new File(["hello"], name, { type: "application/pdf" });
}

function makeFileOfSize(name: string, size: number) {
  const file = makeFile(name);
  Object.defineProperty(file, "size", { value: size });
  return file;
}

test("uploads a file as soon as it is chosen", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), makeFile("Notes.pdf"));

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(1));
  expect(await screen.findByRole("button", { name: "Upload documents" })).toBeEnabled();
});

test("uploads every chosen file one after another", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const files = [makeFile("Lecture 1.pdf"), makeFile("Lecture 2.pdf"), makeFile("Lecture 3.pdf")];

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(3));
  expect(uploads.startedTitles).toEqual(["Lecture 1.pdf", "Lecture 2.pdf", "Lecture 3.pdf"]);
  expect(await screen.findByRole("button", { name: "Upload documents" })).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("accepts exactly the most files allowed at once", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const files = Array.from({ length: MAX_FILES }, (_, index) => makeFile(`Lecture ${index + 1}.pdf`));

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(MAX_FILES), { timeout: 10_000 });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}, 15_000);

test("rejects one file more than allowed without uploading any", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const files = Array.from({ length: MAX_FILES + 1 }, (_, index) => makeFile(`Lecture ${index + 1}.pdf`));

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  expect(await screen.findByRole("alert")).toHaveTextContent(`Choose at most ${MAX_FILES} files at a time.`);
  expect(uploads.startedTitles).toEqual([]);
});

test("skips a file over the size limit and uploads the rest", async () => {
  const uploads = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const tooLarge = makeFileOfSize("Huge.pdf", MAX_FILE_BYTES + 1);
  const files = [makeFile("Lecture 1.pdf"), tooLarge, makeFile("Lecture 2.pdf")];

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(2));
  expect(uploads.startedTitles).toEqual(["Lecture 1.pdf", "Lecture 2.pdf"]);
  expect(screen.getByRole("alert")).toHaveTextContent(`Huge.pdf: Files can be at most ${MAX_FILE_MEGABYTES} MB.`);
});

test("shows an error when the upload fails", async () => {
  mockUploadEndpoints(500);
  renderWithQueryClient(<UploadForm />);

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), makeFile("Notes.pdf"));

  expect(await screen.findByRole("alert")).toHaveTextContent("Notes.pdf: The upload was interrupted. Try again.");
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
  const broken = new File(["broken"], "Broken.pdf", { type: "application/pdf" });
  const files = [broken, makeFile("Lecture 1.pdf")];

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), files);

  await vi.waitFor(() => expect(uploads.completedCount()).toBe(1));
  expect(screen.getByRole("alert")).toHaveTextContent("Broken.pdf: The upload was interrupted. Try again.");
});

type UploadBody = { title: string; course_id?: string; batch_titles?: string[] };

function mockCourseUploads(completeStatuses: number[]) {
  const bodies: UploadBody[] = [];
  server.use(
    http.post(`${API_URL}/documents/uploads`, async ({ request }) => {
      const body = (await request.json()) as UploadBody;
      bodies.push(body);
      const courseId = body.course_id ?? `new-course-${bodies.length}`;
      return HttpResponse.json({ document_id: "doc-1", course_id: courseId, upload_url: STORAGE_URL, headers: {} });
    }),
    http.post(`${API_URL}/documents/doc-1/complete`, () => {
      const status = completeStatuses.shift() ?? 200;
      if (status !== 200) {
        return HttpResponse.json({ detail: "This file can't be read." }, { status });
      }
      return HttpResponse.json(makeDocument());
    }),
  );
  return bodies;
}

const threeFiles = ["One.pdf", "Two.pdf", "Three.pdf"];

test.each([
  { name: "one new course for the whole batch", statuses: [200], courseIds: [undefined, "new-course-1", "new-course-1"] },
  { name: "a new course after the first file is rejected", statuses: [422], courseIds: [undefined, undefined, "new-course-2"] },
  { name: "the same course after a later file is rejected", statuses: [200, 422], courseIds: [undefined, "new-course-1", "new-course-1"] },
  { name: "the same course after an unfinished check", statuses: [409], courseIds: [undefined, "new-course-1", "new-course-1"] },
])("a library upload uses $name", async ({ statuses, courseIds }) => {
  mockUploadEndpoints(200);
  const bodies = mockCourseUploads(statuses);
  renderWithQueryClient(<UploadForm />);

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), threeFiles.map(makeFile));
  await screen.findByRole("button", { name: "Upload documents" });

  expect(bodies.map((body) => body.course_id)).toEqual(courseIds);
  const titleRequests = bodies.map((body) => body.batch_titles);
  expect(titleRequests).toEqual(courseIds.map((id, index) => (id ? undefined : threeFiles.slice(index))));
});

test("uploads into the given course, even after a rejected file", async () => {
  mockUploadEndpoints(200);
  const bodies = mockCourseUploads([422]);
  renderWithQueryClient(<UploadForm label="Upload" courseId="course-1" />);

  await userEvent.upload(screen.getByLabelText(INPUT_LABEL), threeFiles.slice(0, 2).map(makeFile));
  await screen.findByRole("button", { name: "Upload" });

  expect(bodies.map((body) => body.course_id)).toEqual(["course-1", "course-1"]);
  expect(screen.getByRole("alert")).toHaveTextContent("One.pdf: This file can't be read.");
});
