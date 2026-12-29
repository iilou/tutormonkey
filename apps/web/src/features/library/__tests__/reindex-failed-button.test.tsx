import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ReindexFailedButton } from "../components/reindex-failed-button";

test("one document that can't be reindexed doesn't stop the others", async () => {
  const retried: unknown[] = [];
  server.use(
    http.post(`${API_URL}/documents/:documentId/index/retry`, ({ params }) => {
      retried.push(params.documentId);
      if (params.documentId === "doc-1") {
        return HttpResponse.json({ detail: "Document not found." }, { status: 404 });
      }
      return HttpResponse.json(makeDocument({ id: String(params.documentId), index_status: "queued" }));
    }),
  );
  const documents = ["doc-1", "doc-2", "doc-3"].map((id) => makeDocument({ id, index_status: "failed" }));
  renderWithQueryClient(<ReindexFailedButton documents={documents} />);

  await userEvent.click(screen.getByRole("button", { name: "Reindex 3 failed" }));

  await waitFor(() => expect(retried).toEqual(["doc-1", "doc-2", "doc-3"]));
  expect(await screen.findByText("Document not found.")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Reindex 3 failed" })).toBeEnabled();
});
