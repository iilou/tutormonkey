import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";

import { API_URL, makeCourse } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";

import { useCourses } from "../api/get-courses";
import { useDocumentOrder } from "../hooks/use-document-order";

const documents = ["a", "b", "c"].map((id) => ({ id, display_name: id, file_type: "pdf" as const }));
const fallbackCourse = makeCourse({ documents });

function renderOrder() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    () => {
      const coursesQuery = useCourses();
      return { ...useDocumentOrder(coursesQuery.data?.[0] ?? fallbackCourse), isLoaded: coursesQuery.isSuccess };
    },
    { wrapper },
  );
}

test("shows the new order at once and keeps it after saving", async () => {
  let saved = makeCourse({ documents });
  let sentIds: string[] = [];
  server.use(
    http.get(`${API_URL}/courses`, () => HttpResponse.json([saved])),
    http.put(`${API_URL}/courses/course-1/documents/order`, async ({ request }) => {
      sentIds = ((await request.json()) as { document_ids: string[] }).document_ids;
      saved = makeCourse({ documents: [documents[2], documents[0], documents[1]] });
      return HttpResponse.json(saved);
    }),
  );
  const { result } = renderOrder();
  await waitFor(() => expect(result.current.isLoaded).toBe(true));

  act(() => result.current.reorder(["c", "a", "b"]));
  expect(result.current.documentIds).toEqual(["c", "a", "b"]);

  await waitFor(() => expect(sentIds).toEqual(["c", "a", "b"]));
  await waitFor(() => expect(result.current.documentIds).toEqual(["c", "a", "b"]));
  expect(result.current.error).toBeNull();
});

test("goes back to the saved order when saving fails", async () => {
  server.use(
    http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ documents })])),
    http.put(`${API_URL}/courses/course-1/documents/order`, () =>
      HttpResponse.json({ detail: "This course has changed. Try again." }, { status: 409 }),
    ),
  );
  const { result } = renderOrder();
  await waitFor(() => expect(result.current.isLoaded).toBe(true));

  act(() => result.current.reorder(["c", "a", "b"]));

  await waitFor(() => expect(result.current.error?.message).toBe("This course has changed. Try again."));
  await waitFor(() => expect(result.current.documentIds).toEqual(["a", "b", "c"]));

  act(() => result.current.clearError());
  await waitFor(() => expect(result.current.error).toBeNull());
});
