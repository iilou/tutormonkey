import { fetchModels } from "@/features/chat/api";
import { authenticatedApiResponse } from "@/lib/api/authenticated-response";

export function GET(request: Request) {
  return authenticatedApiResponse((token) => fetchModels(token, request.signal));
}
