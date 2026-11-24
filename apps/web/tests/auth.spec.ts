import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { expect, test } from "@playwright/test";
import type { DocumentMetadata } from "@/features/library/types";
import { createPdfFixture } from "./pdf-fixture";

const appOrigin = "http://127.0.0.1:3100";
const authOrigin = "http://127.0.0.1:3101";
const subject = "1bffdd23-b96c-48bd-8a46-ebb943dd8eb2";
const documentId = "e9feaae9-92b3-4f0e-baf4-a1c583c1c850";
const user = { id: subject, aud: "authenticated", role: "authenticated" };
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "ES256", use: "sig" };

function encode(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function issueSession(expiresIn: number, refreshToken: string) {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + expiresIn;
  const signingInput = [
    encode({ alg: "ES256", typ: "JWT", kid: jwk.kid }),
    encode({ sub: subject, iss: `${authOrigin}/auth/v1`, aud: user.aud, role: user.role, iat, exp }),
  ].join(".");
  const signature = sign("sha256", Buffer.from(signingInput), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  return {
    access_token: `${signingInput}.${signature}`,
    refresh_token: refreshToken,
    expires_in: expiresIn,
    expires_at: exp,
    token_type: "bearer",
    user,
  };
}

async function jsonBody(request: IncomingMessage) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
  }
  return JSON.parse(body);
}

function json(response: ServerResponse, status: number, payload: object) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

let challenge: string | null = null;
let refreshed = 0;
let signedOut = 0;
let apiCalls = 0;
let currentAccessToken = "";
let interruptNextUpload = true;
const library = new Map<string, DocumentMetadata>();
const pendingDeletions = new Map<string, DocumentMetadata>();
const deletionFailures = new Set<string>();
let failDeletionListing = false;
const metadataFailures = new Set<string>();
const delayedDownloads = new Set<string>();
const receivedUploads = new Set<string>();
const readerFiles = new Map<string, Buffer>();
const downloadFailures = new Map<string, number>();
const downloadAttempts = new Map<string, string[]>();
let signedReads = 0;

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", authOrigin);

  if (url.pathname === "/auth/v1/authorize") {
    challenge = url.searchParams.get("code_challenge");
    const callback = url.searchParams.get("redirect_to");
    if (
      url.searchParams.get("provider") !== "google" ||
      url.searchParams.get("code_challenge_method") !== "s256" ||
      !challenge ||
      !callback ||
      new URL(callback).origin !== appOrigin ||
      new URL(callback).pathname !== "/auth/callback"
    ) {
      json(response, 400, { message: "Unexpected OAuth request" });
      return;
    }

    const destination = new URL(callback);
    destination.searchParams.set("code", "test-oauth-code");
    response.writeHead(302, { Location: destination.href });
    response.end();
    return;
  }

  if (url.pathname === "/auth/v1/token") {
    const body = await jsonBody(request);
    const grant = url.searchParams.get("grant_type");
    if (
      grant === "pkce" &&
      body.auth_code === "test-oauth-code" &&
      typeof body.code_verifier === "string" &&
      createHash("sha256").update(body.code_verifier).digest("base64url") === challenge
    ) {
      json(response, 200, issueSession(1, "initial-refresh-token"));
      return;
    }
    if (grant === "refresh_token" && body.refresh_token === "initial-refresh-token") {
      const session = issueSession(3600, "rotated-refresh-token");
      currentAccessToken = session.access_token;
      refreshed++;
      json(response, 200, session);
      return;
    }
    json(response, 400, { code: "invalid_grant", message: "Unexpected token request" });
    return;
  }

  if (url.pathname === "/auth/v1/.well-known/jwks.json") {
    json(response, 200, { keys: [jwk] });
    return;
  }

  if (url.pathname.startsWith("/read/")) {
    const id = url.pathname.split("/")[2];
    if (delayedDownloads.delete(id)) {
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    const file = readerFiles.get(id);
    const attempts = downloadAttempts.get(id) ?? [];
    attempts.push(url.searchParams.get("signature") ?? "");
    downloadAttempts.set(id, attempts);
    const failures = downloadFailures.get(id) ?? 0;
    if (failures > 0) {
      downloadFailures.set(id, failures - 1);
      response.writeHead(403).end();
      return;
    }
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "Access-Control-Allow-Origin": appOrigin,
      "Content-Type": "application/octet-stream",
      "Content-Length": file.byteLength,
    }).end(file);
    return;
  }

  if (url.pathname.startsWith("/transfer/")) {
    const id = url.pathname.split("/").at(-1)!;
    const document = library.get(id);
    const cors = {
      "Access-Control-Allow-Origin": appOrigin,
      "Access-Control-Allow-Methods": "PUT",
      "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
    };
    if (request.method === "OPTIONS") {
      response.writeHead(204, cors).end();
      return;
    }
    const valid = document && request.method === "PUT"
      && request.headers["if-none-match"] === "*"
      && request.headers["content-type"] === "application/octet-stream"
      && Number(request.headers["content-length"]) === document.file_size;
    if (!valid) {
      response.writeHead(400, cors).end();
      return;
    }
    for await (const _ of request) {
      // Consume the direct transfer before reporting completion.
    }
    if (document.title === "retry.txt" && interruptNextUpload) {
      interruptNextUpload = false;
      await new Promise((resolve) => setTimeout(resolve, 600));
      response.writeHead(503, cors).end();
      return;
    }
    receivedUploads.add(id);
    response.writeHead(200, cors).end();
    return;
  }

  const authorized = currentAccessToken && request.headers.authorization === `Bearer ${currentAccessToken}`;
  if (url.pathname === "/documents" && authorized) {
    apiCalls++;
    json(response, 200, [...library.values()]);
    return;
  }
  if (url.pathname === "/documents/deletions" && authorized) {
    if (failDeletionListing) {
      failDeletionListing = false;
      json(response, 503, { code: "service_unavailable", detail: "Try again." });
      return;
    }
    json(response, 200, [...pendingDeletions.values()].map(({ id, title }) => ({ id, title })));
    return;
  }
  if (url.pathname === "/documents/uploads" && request.method === "POST" && authorized) {
    const { title, file_size } = await jsonBody(request);
    const id = randomUUID();
    library.set(id, {
      id, title, file_size, file_type: "text", upload_status: "pending",
      reading_position: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    });
    json(response, 201, {
      document_id: id, upload_url: `${authOrigin}/transfer/${id}`,
      headers: { "Content-Type": "application/octet-stream", "If-None-Match": "*" },
    });
    return;
  }
  if (url.pathname.endsWith("/complete") && request.method === "POST" && authorized) {
    const id = url.pathname.split("/")[2];
    const document = library.get(id);
    if (!document || !receivedUploads.has(id)) {
      json(response, 409, { code: "conflict", detail: "The file has not reached storage. Upload it again." });
      return;
    }
    if (document.title === "invalid.bin") {
      document.upload_status = "failed";
      json(response, 422, { code: "validation_error", detail: "Use a PDF or readable UTF-8 text file." });
      return;
    }
    document.upload_status = "available";
    json(response, 200, document);
    return;
  }
  if (url.pathname.endsWith("/content-url") && authorized) {
    const id = url.pathname.split("/")[2];
    const document = library.get(id);
    if (!document) {
      json(response, 404, { code: "not_found", detail: "Document not found" });
    } else if (document.upload_status !== "available") {
      json(response, 409, { code: "conflict", detail: "This document is not available to read." });
    } else {
      json(response, 200, { content_url: `${authOrigin}/read/${id}?signature=${++signedReads}` });
    }
    return;
  }
  if (url.pathname.endsWith("/reading-position") && request.method === "PATCH" && authorized) {
    const document = library.get(url.pathname.split("/")[2]);
    if (!document) {
      json(response, 404, { code: "not_found", detail: "Document not found" });
      return;
    }
    document.reading_position = await jsonBody(request);
    json(response, 200, document);
    return;
  }
  if (url.pathname.startsWith("/documents/") && request.method === "DELETE" && authorized) {
    const id = url.pathname.split("/")[2];
    const document = library.get(id) ?? pendingDeletions.get(id);
    if (!document) {
      json(response, 404, { code: "not_found", detail: "Document not found" });
      return;
    }
    library.delete(id);
    if (deletionFailures.delete(id)) {
      pendingDeletions.set(id, document);
      json(response, 503, { code: "service_unavailable", detail: "Document storage is unavailable." });
      return;
    }
    pendingDeletions.delete(id);
    readerFiles.delete(id);
    response.writeHead(204).end();
    return;
  }
  if (url.pathname.startsWith("/documents/") && authorized) {
    if (metadataFailures.delete(url.pathname.split("/")[2])) {
      json(response, 503, { code: "service_unavailable", detail: "Try again." });
      return;
    }
    const stored = library.get(url.pathname.split("/")[2]);
    if (stored) {
      json(response, 200, stored);
      return;
    }
    if (url.pathname !== `/documents/${documentId}`) {
      json(response, 404, { code: "not_found", detail: "Document not found" });
      return;
    }
    json(response, 200, {
      id: documentId,
      title: "Example PDF",
      file_type: "pdf",
      file_size: 42,
      upload_status: "available",
      reading_position: { page: 3 },
      created_at: "2026-11-23T00:00:00Z",
      updated_at: "2026-11-23T00:00:00Z",
    });
    return;
  }
  if (url.pathname === "/auth/v1/logout" && url.searchParams.get("scope") === "local" && authorized) {
    signedOut++;
    response.writeHead(204);
    response.end();
    return;
  }
  json(response, 404, { message: "Unexpected request" });
});

test.beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(3101, "127.0.0.1", resolve);
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("authenticated library uploads show progress, support retry, and display validation errors", async ({ page, context }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  const anonymousMetadata = await page.request.get(`/api/documents/${documentId}`);
  expect(anonymousMetadata.status()).toBe(401);
  expect(await anonymousMetadata.json()).toEqual({
    code: "unauthorized",
    detail: "Authentication required",
  });

  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("No documents yet.")).toBeVisible();
  expect(refreshed).toBe(1);
  expect(apiCalls).toBe(1);
  const sessionCookie = (await context.cookies()).find((cookie) => cookie.name.endsWith("-auth-token"));
  expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.reload();
  await expect(page.getByText("No documents yet.")).toBeVisible();
  expect(refreshed).toBe(1);
  expect(apiCalls).toBe(2);

  const metadata = await page.request.get(`/api/documents/${documentId}`);
  expect(metadata.status()).toBe(200);
  expect(metadata.headers()["cache-control"]).toBe("private, no-store");
  expect(await metadata.json()).toMatchObject({ id: documentId, title: "Example PDF" });
  const missingMetadata = await page.request.get("/api/documents/a98b436e-aafc-40aa-9ee1-0532aa839271");
  expect(missingMetadata.status()).toBe(404);
  expect(await missingMetadata.json()).toEqual({
    code: "not_found",
    detail: "Document not found",
  });

  const file = page.getByLabel("Choose a PDF or text file");
  const upload = page.getByRole("button", { name: "Upload", exact: true });
  await file.setInputFiles({ name: "retry.txt", mimeType: "text/plain", buffer: Buffer.from("Notes") });
  await upload.click();
  await expect(page.getByRole("progressbar", { name: "Upload progress" })).toBeVisible();
  await expect(page.getByText("The upload didn’t finish. Try again.")).toBeVisible();
  const interrupted = page.getByRole("listitem").filter({ hasText: "retry.txt" });
  await expect(interrupted.getByText("Pending", { exact: true })).toBeVisible();
  await interrupted.getByRole("button", { name: "Check upload" }).click();
  await expect(interrupted.getByText("The file has not reached storage. Upload it again.")).toBeVisible();
  await upload.click();
  await expect(page.getByText("Upload complete.")).toBeVisible();
  await expect(interrupted.getByText("Available", { exact: true })).toHaveCount(1);

  await file.setInputFiles({
    name: "invalid.bin", mimeType: "application/octet-stream", buffer: Buffer.from([0, 1]),
  });
  await upload.click();
  await expect(page.getByText("Use a PDF or readable UTF-8 text file.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "invalid.bin" })
    .getByText("Failed", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(signedOut).toBe(1);
  expect((await context.cookies()).some((cookie) => cookie.name.endsWith("-auth-token"))).toBe(false);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a failed OAuth callback gives a retry message on the app origin", async ({ page }) => {
  await page.goto("/auth/callback?error=access_denied&next=https%3A%2F%2Fexample.com");
  await expect(page).toHaveURL(`${appOrigin}/sign-in?error=oauth`);
  await expect(page.getByRole("status")).toHaveText("Google sign-in didn’t finish. Try again.");
});

test("the reader saves positions across refresh and deletion revokes file access", async ({ page, context }) => {
  test.slow();
  const session = issueSession(3600, "reader-refresh-token");
  currentAccessToken = session.access_token;
  await context.addCookies([{
    name: "sb-127-auth-token",
    value: `base64-${encode(session)}`,
    url: appOrigin,
    httpOnly: true,
    sameSite: "Lax",
  }]);

  function addFile(title: string, file_type: "pdf" | "text", bytes: Buffer) {
    const id = randomUUID();
    const created = new Date().toISOString();
    library.set(id, {
      id, title, file_type, file_size: bytes.byteLength, upload_status: "available",
      reading_position: null, created_at: created, updated_at: created,
    });
    readerFiles.set(id, bytes);
    return id;
  }

  const pdfId = addFile("Reader fixture.pdf", "pdf", createPdfFixture(
    "Opening page", "Second lighthouse", "Third lighthouse",
  ));
  const text = "A🙂<b>literal</b>\n\n" + "Another line.\n".repeat(150);
  const textId = addFile("Literal fixture.txt", "text", Buffer.from(text));
  addFile("Corrupt fixture.pdf", "pdf", Buffer.from("%PDF-unreadable"));
  downloadFailures.set(pdfId, 1);
  downloadFailures.set(textId, 2);
  delayedDownloads.add(pdfId);
  failDeletionListing = true;
  metadataFailures.add(pdfId);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  const documentLink = page.getByRole("link", { name: "Reader fixture.pdf" });
  await expect(documentLink).toBeVisible();
  const deletionError = page.getByText("Couldn’t check pending deletions.");
  await expect(deletionError).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(deletionError).toHaveCount(0);

  await documentLink.click();
  await expect(page.getByText("Couldn’t load this document.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Loading document…")).toBeVisible();
  const pdf = page.getByRole("region", { name: "PDF page" });
  await expect(pdf.getByText("Opening page")).toBeVisible();
  await expect(pdf.locator("canvas")).toHaveCount(1);
  expect(downloadAttempts.get(pdfId)).toHaveLength(2);
  expect(new Set(downloadAttempts.get(pdfId)).size).toBe(2);
  await expect(page.getByRole("button", { name: "Previous page" })).toBeDisabled();
  const next = page.getByRole("button", { name: "Next page" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(pdf.getByText("Second lighthouse")).toBeVisible();
  await expect(pdf.locator("canvas")).toHaveCount(1);
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(pdf.getByText("Opening page")).toBeVisible();
  const pageInput = page.getByRole("spinbutton", { name: "Page" });
  await pageInput.fill("3");
  await pageInput.press("Enter");
  await expect(pdf.getByText("Third lighthouse")).toBeVisible();
  await expect(next).toBeDisabled();
  const originalWidth = await pdf.locator("canvas").evaluate((canvas) => canvas.getBoundingClientRect().width);
  const zoomIn = page.getByRole("button", { name: "Zoom in" });
  await zoomIn.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Zoom", { exact: true })).toHaveText("125%");
  await expect.poll(() => pdf.locator("canvas").evaluate((canvas) => canvas.getBoundingClientRect().width))
    .toBeGreaterThan(originalWidth);

  const search = page.getByRole("searchbox", { name: "Find in PDF" });
  await search.fill("LIGHTHOUSE");
  await search.press("Enter");
  await expect(page.getByText("2 matching pages")).toBeVisible();
  await page.getByRole("button", { name: "Next match" }).click();
  const match = pdf.getByText("Second lighthouse");
  await expect(match).toBeVisible();
  await expect.poll(() => page.evaluate(() => CSS.highlights.get("pdf-match")?.size)).toBe(1);
  await match.evaluate((node) => {
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.getByRole("button", { name: "Capture selection" }).click();
  await expect(page.getByText("Captured selection on page 2.")).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByRole("button", { name: "Next match" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
  await expect.poll(() => library.get(pdfId)?.reading_position).toEqual({ page: 2 });
  await expect.poll(() => page.evaluate((id) => sessionStorage.getItem(`tutormonkey:pending-position:${id}`), pdfId)).toBeNull();
  await page.reload();
  await expect(pdf.getByText("Second lighthouse")).toBeVisible();

  await page.getByRole("link", { name: "Back to library" }).click();
  await page.getByRole("link", { name: "Literal fixture.txt" }).click();
  await expect(page.getByText("Couldn’t open the file.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  const textRegion = page.getByRole("region", { name: "Text document" });
  const pre = textRegion.locator("pre");
  await expect(pre).toBeVisible();
  expect(await pre.textContent()).toBe(text);
  await expect(textRegion.locator("b")).toHaveCount(0);
  expect(await textRegion.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await textRegion.focus();
  await page.keyboard.press("End");
  await expect.poll(() => textRegion.evaluate((element) =>
    element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThan(2);
  await textRegion.evaluate((element) => { element.scrollTop = 850; });
  await expect.poll(() => {
    const position = library.get(textId)?.reading_position;
    return Boolean(position && "offset" in position && position.offset > 200 && position.offset < 900);
  }).toBe(true);
  await expect.poll(() => page.evaluate((id) => sessionStorage.getItem(`tutormonkey:pending-position:${id}`), textId)).toBeNull();
  await page.reload();
  await expect.poll(async () => Math.abs(await textRegion.evaluate((element) => element.scrollTop) - 850)).toBeLessThan(40);
  await textRegion.evaluate((element) => { element.scrollTop = 0; });
  await pre.evaluate((node) => {
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.setStart(node.firstChild!, 3);
    range.setEnd(node.firstChild!, 6);
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.getByRole("button", { name: "Capture selection" }).click();
  await expect(page.getByText("Captured text at offsets 3–6.")).toBeVisible();

  await page.getByRole("link", { name: "Back to library" }).click();
  await page.getByRole("link", { name: "Corrupt fixture.pdf" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Couldn’t render this PDF.");
  await expect(page.getByRole("link", { name: "Back to library" })).toBeVisible();

  const signed = await page.request.get(`/api/documents/${pdfId}/content-url`);
  const { content_url: oldUrl } = await signed.json();
  expect((await page.request.get(oldUrl)).ok()).toBe(true);
  const forged = await page.request.patch(`/api/documents/${pdfId}/reading-position`, {
    headers: { Origin: "https://wrong.example" }, data: { page: 1 },
  });
  expect(forged.status()).toBe(403);

  await page.getByRole("link", { name: "Back to library" }).click();
  const deletePdf = page.getByRole("button", { name: "Delete Reader fixture.pdf" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await deletePdf.click();
  await expect(page.getByRole("link", { name: "Reader fixture.pdf" })).toBeVisible();
  deletionFailures.add(pdfId);
  page.once("dialog", (dialog) => dialog.accept());
  await deletePdf.click();
  const retry = page.getByRole("button", { name: "Retry deletion Reader fixture.pdf" });
  await expect(retry).toBeVisible();
  await expect(page.getByRole("link", { name: "Reader fixture.pdf" })).toHaveCount(0);
  expect((await page.request.get(`/api/documents/${pdfId}/content-url`)).status()).toBe(404);
  await page.reload();
  await retry.click();
  await expect(retry).toHaveCount(0);
  expect((await page.request.get(oldUrl)).status()).toBe(404);
});

test("an expired session that cannot refresh cannot open the dashboard", async ({ page, context }) => {
  await context.addCookies([{
    name: "sb-127-auth-token",
    value: `base64-${encode(issueSession(-60, "revoked-refresh-token"))}`,
    url: appOrigin,
    httpOnly: true,
    sameSite: "Lax",
  }]);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Library" })).toHaveCount(0);
});
