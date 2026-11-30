import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { UploadForm } from "../components/upload-form";

const STORAGE_URL = "http://storage.test/upload";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "PUT",
  "Access-Control-Allow-Headers": "*",
};

function mockUploadEndpoints(storageStatus: number) {
  let isCompleted = false;
  server.use(
    http.post(`${API_URL}/documents/uploads`, () =>
      HttpResponse.json({ document_id: "doc-1", upload_url: STORAGE_URL, headers: {} }),
    ),
    http.options(STORAGE_URL, () => new HttpResponse(null, { status: 204, headers: corsHeaders })),
    http.put(STORAGE_URL, () => new HttpResponse(null, { status: storageStatus, headers: corsHeaders })),
    http.post(`${API_URL}/documents/doc-1/complete`, () => {
      isCompleted = true;
      return HttpResponse.json(makeDocument());
    }),
  );
  return () => isCompleted;
}

test("uploads a file as soon as it is chosen", async () => {
  const wasCompleted = mockUploadEndpoints(200);
  renderWithQueryClient(<UploadForm />);
  const file = new File(["hello"], "Notes.txt", { type: "text/plain" });

  await userEvent.upload(screen.getByLabelText("Choose a PDF or text file"), file);

  await vi.waitFor(() => expect(wasCompleted()).toBe(true));
  expect(await screen.findByRole("button", { name: "Upload document" })).toBeEnabled();
});

test("shows an error when the upload fails", async () => {
  mockUploadEndpoints(500);
  renderWithQueryClient(<UploadForm />);
  const file = new File(["hello"], "Notes.txt", { type: "text/plain" });

  await userEvent.upload(screen.getByLabelText("Choose a PDF or text file"), file);

  expect(await screen.findByRole("alert")).toHaveTextContent("The upload was interrupted. Try again.");
});
