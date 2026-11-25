export type ApiErrorBody = {
  code: string;
  detail: string;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
  ) {
    super(detail);
    this.name = "ApiError";
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    typeof value.code === "string" &&
    "detail" in value &&
    typeof value.detail === "string"
  );
}

export async function requestResponse(url: string | URL, init: RequestInit = {}): Promise<Response> {
  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) {
      const error: unknown = await response.json().catch(() => null);
      if (isApiErrorBody(error)) {
        throw new ApiError(response.status, error.code, error.detail);
      }
      throw new ApiError(response.status, "request_failed", "Request failed");
    }
    return response;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (init.signal?.aborted) {
      if (init.signal.reason?.name === "TimeoutError") {
        throw new ApiError(504, "upstream_timeout", "API request timed out");
      }
      throw error;
    }
    throw new ApiError(502, "upstream_unavailable", "API unavailable");
  }
}

export async function requestJson<T>(url: string | URL, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  const response = await requestResponse(url, { ...init, headers });
  if (response.status === 204) return undefined as T;
  return response.json().catch(() => {
    if (init.signal?.aborted && init.signal.reason?.name === "TimeoutError") {
      throw new ApiError(504, "upstream_timeout", "API request timed out");
    }
    if (init.signal?.aborted) throw init.signal.reason;
    throw new ApiError(502, "upstream_unavailable", "API unavailable");
  }) as Promise<T>;
}
