import { fetchDocuments } from "@/features/library/api";
import { authenticatedApiResponse } from "@/lib/api/authenticated-response";

export function GET(request: Request) {
  return authenticatedApiResponse((token) => fetchDocuments(token, request.signal));
}
