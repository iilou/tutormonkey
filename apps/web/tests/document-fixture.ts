import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { test as base, type BrowserContext } from "@playwright/test";
import type { Annotation } from "@/features/annotations/types";
import type { ChatModel, Conversation, Message } from "@/features/chat/types";
import type { DocumentIndexStatus, DocumentMetadata } from "@/features/library/types";
import type { Citation, DocumentLocation } from "@/lib/document-location";

export const appOrigin = "http://127.0.0.1:3100";
const authOrigin = "http://127.0.0.1:3101";
const subject = "1bffdd23-b96c-48bd-8a46-ebb943dd8eb2";
const user = { id: subject, aud: "authenticated", role: "authenticated" };
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: randomUUID(), alg: "ES256", use: "sig" };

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

function createBackend() {
  let challenge: string | null = null;
  let refreshed = 0;
  let signedOut = 0;
  let apiCalls = 0;
  let currentAccessToken = "";
  let interruptNextUpload = true;
  const library = new Map<string, DocumentMetadata>();
  let rejectedListing: ReturnType<typeof Promise.withResolvers<void>> | undefined;
  const conversations = new Map<string, Conversation>();
  const messages = new Map<string, Message[]>();
  const submittedChats: Array<{ key: string | undefined; body: unknown }> = [];
  let replyGate: ReturnType<typeof Promise.withResolvers<void>> | undefined;
  let retrievalNotice: string | undefined;
  let replyCitations: Citation[] = [];
  let quotaReached = false;
  let interruptedChats = 0;
  const messageSources = new Map<string, DocumentLocation[]>();
  const annotations = new Map<string, Annotation>();
  const annotationReads: string[] = [];
  const rejectedAnnotationListings = new Map<string, ReturnType<typeof Promise.withResolvers<void>>>();
  let models: ChatModel[] = [];
  let failConversationListing = false;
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
  const positionDelays = new Map<string, Promise<void>>();
  const savingPositions = new Set<string>();
  let overlappingPositionWrites = false;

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
    const streamPath = url.pathname.match(/^\/conversations\/([^/]+)\/messages\/stream$/);
    if (streamPath && authorized && request.method === "POST") {
      const [ , conversationId] = streamPath;
      const body = await jsonBody(request);
      submittedChats.push({ key: request.headers["idempotency-key"]?.toString(), body });
      if (quotaReached) {
        json(response, 429, { code: "quota_exceeded", detail: "Your daily AI budget is exhausted." });
        return;
      }
      if (!conversations.has(conversationId)) {
        json(response, 404, { code: "not_found", detail: "Conversation not found" });
        return;
      }
      const gate = replyGate;
      replyGate = undefined;
      const created_at = new Date().toISOString();
      const answer: Message = {
        id: randomUUID(), role: "assistant", content: "First 👋", model: body.model, status: "streaming", created_at,
      };
      messages.set(conversationId, [
        ...(messages.get(conversationId) ?? []),
        { id: randomUUID(), role: "user", content: body.question, status: "completed", created_at },
        answer,
      ]);
      const id = randomUUID();
      const closed = Promise.withResolvers<void>();
      response.once("close", () => {
        if (!response.writableEnded) {
          answer.status = "cancelled";
          interruptedChats++;
        }
        closed.resolve();
      });
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write(`event: start\ndata: ${JSON.stringify({ id, message_id: answer.id, status: "reserved" })}\n\n`);
      if (retrievalNotice) {
        response.write(`event: notice\ndata: ${JSON.stringify({ detail: retrievalNotice })}\n\n`);
      }
      response.write(`event: delta\ndata: ${JSON.stringify({ text: answer.content })}\n\n`);
      if (gate) await Promise.race([gate.promise, closed.promise]);
      if (!response.destroyed) {
        answer.content += " and final.";
        answer.status = "completed";
        response.write('event: delta\ndata: {"text":" and final."}\n\n');
        if (replyCitations.length) {
          answer.citations = replyCitations;
          response.write(`event: citations\ndata: ${JSON.stringify({ citations: replyCitations })}\n\n`);
        }
        response.end(`event: done\ndata: ${JSON.stringify({ id, message_id: answer.id, status: "completed" })}\n\n`);
      }
      return;
    }
    const annotationCollection = url.pathname.match(/^\/documents\/([^/]+)\/annotations$/);
    if (annotationCollection && authorized) {
      const documentId = annotationCollection[1];
      const saved = [...annotations.values()].filter((item) => item.document_id === documentId);
      if (!library.has(documentId)) {
        json(response, 404, { code: "not_found", detail: "Document not found" });
      } else if (request.method === "POST") {
        const { message_id } = await jsonBody(request);
        const existing = saved.find((item) => item.message_id === message_id);
        const message = [...conversations.values()].filter((item) => item.document_id === documentId)
          .flatMap((item) => messages.get(item.id) ?? [])
          .find((item) => item.id === message_id && item.role === "assistant" && item.status === "completed");
        if (existing) {
          json(response, 201, existing);
        } else if (message) {
          const annotation = {
            id: randomUUID(), document_id: documentId, message_id, content: message.content,
            sources: messageSources.get(message_id) ?? [], created_at: new Date().toISOString(),
            citations: message.citations,
          };
          annotations.set(annotation.id, annotation);
          json(response, 201, annotation);
        } else {
          json(response, 404, { code: "not_found", detail: "Completed response not found" });
        }
      } else {
        annotationReads.push(documentId);
        const rejected = rejectedAnnotationListings.get(documentId);
        if (rejected) {
          rejectedAnnotationListings.delete(documentId);
          await rejected.promise;
          json(response, 503, { code: "service_unavailable", detail: "Try again." });
        } else {
          json(response, 200, saved.reverse());
        }
      }
      return;
    }
    const annotationPath = url.pathname.match(/^\/annotations\/([^/]+)$/);
    if (annotationPath && authorized && request.method === "DELETE") {
      if (annotations.delete(annotationPath[1])) response.writeHead(204).end();
      else json(response, 404, { code: "not_found", detail: "Annotation not found" });
      return;
    }
    if (url.pathname === "/models" && authorized) {
      json(response, 200, models);
      return;
    }
    const conversationCollection = url.pathname.match(/^\/documents\/([^/]+)\/conversations$/);
    if (conversationCollection && authorized) {
      const documentId = conversationCollection[1];
      if (library.get(documentId)?.upload_status !== "available") {
        json(response, 404, { code: "not_found", detail: "Document not found" });
      } else if (request.method === "POST") {
        const { title } = await jsonBody(request);
        const id = randomUUID();
        const created = new Date().toISOString();
        const conversation = {
          id, document_id: documentId, title, created_at: created, updated_at: created,
        };
        conversations.set(id, conversation);
        json(response, 201, conversation);
      } else if (failConversationListing) {
        failConversationListing = false;
        json(response, 503, { code: "service_unavailable", detail: "Try again." });
      } else {
        json(response, 200, [...conversations.values()].reverse().filter((row) => row.document_id === documentId));
      }
      return;
    }
    const conversationPath = url.pathname.match(/^\/conversations\/([^/]+)(\/messages)?$/);
    if (conversationPath && authorized) {
      const [, id, history] = conversationPath;
      const conversation = conversations.get(id);
      if (!conversation) {
        json(response, 404, { code: "not_found", detail: "Conversation not found" });
      } else if (history) {
        json(response, 200, messages.get(id) ?? []);
      } else if (request.method === "PATCH") {
        const { title } = await jsonBody(request);
        conversation.title = title;
        conversation.updated_at = new Date().toISOString();
        json(response, 200, conversation);
      } else {
        conversations.delete(id);
        const messageIds = new Set((messages.get(id) ?? []).map((message) => message.id));
        for (const item of annotations.values()) {
          if (item.message_id && messageIds.has(item.message_id)) item.message_id = null;
        }
        messages.delete(id);
        response.writeHead(204).end();
      }
      return;
    }
    if (url.pathname === "/documents" && authorized) {
      apiCalls++;
      if (rejectedListing) {
        const listing = rejectedListing;
        rejectedListing = undefined;
        await listing.promise;
        json(response, 503, { code: "service_unavailable", detail: "Try again." });
        return;
      }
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
      const id = url.pathname.split("/")[2];
      const document = library.get(id);
      if (!document) {
        json(response, 404, { code: "not_found", detail: "Document not found" });
        return;
      }
      const position = await jsonBody(request);
      if (savingPositions.has(id)) overlappingPositionWrites = true;
      savingPositions.add(id);
      const wait = positionDelays.get(id);
      positionDelays.delete(id);
      await wait;
      document.reading_position = position;
      document.updated_at = new Date().toISOString();
      savingPositions.delete(id);
      response.writeHead(204).end();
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
    if (url.pathname.endsWith("/index/retry") && request.method === "POST" && authorized) {
      const stored = library.get(url.pathname.split("/")[2]);
      const { version } = await jsonBody(request);
      if (stored?.indexing?.version !== version || !stored?.indexing?.can_retry) {
        json(response, 409, { code: "conflict", detail: "Indexing cannot be retried for this version." });
        return;
      }
      stored.indexing = { status: "pending", active: stored.indexing.active, version: version + 1, error_code: null, can_retry: false };
      json(response, 200, stored.indexing);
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
      json(response, 404, { code: "not_found", detail: "Document not found" });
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

  return {
    server,
    get refreshed() { return refreshed; },
    get signedOut() { return signedOut; },
    get apiCalls() { return apiCalls; },
    get submittedChats() { return submittedChats; },
    get interruptedChats() { return interruptedChats; },
    holdNextReply() {
      const gate = Promise.withResolvers<void>();
      replyGate = gate;
      return gate.resolve;
    },
    setQuotaReached: () => { quotaReached = true; },
    get overlappingPositionWrites() { return overlappingPositionWrites; },
    position: (id: string) => library.get(id)?.reading_position,
    attemptedDownloads: (id: string) => downloadAttempts.get(id) ?? [],
    failDownloads: (id: string, count: number) => downloadFailures.set(id, count),
    delayDownload: (id: string) => delayedDownloads.add(id),
    failNextDeletionListing: () => { failDeletionListing = true; },
    holdNextFailedListing() {
      rejectedListing = Promise.withResolvers<void>();
      return rejectedListing.resolve;
    },
    annotationReads,
    holdNextFailedAnnotationListing(documentId: string) {
      const listing = Promise.withResolvers<void>();
      rejectedAnnotationListings.set(documentId, listing);
      return listing.resolve;
    },
    failMetadata: (id: string) => metadataFailures.add(id),
    setIndexing(id: string, indexing: DocumentIndexStatus) {
      const document = library.get(id);
      if (!document) throw new Error("Unknown fixture document");
      document.indexing = indexing;
    },
    failDeletion: (id: string) => deletionFailures.add(id),
    failNextConversationListing: () => { failConversationListing = true; },
    setModels: (available: ChatModel[]) => { models = available; },
    setRetrievalNotice: (detail: string) => { retrievalNotice = detail; },
    setReplyCitations: (citations: Citation[]) => { replyCitations = citations; },
    addMessage(conversationId: string, message: Pick<Message, "role" | "content" | "status">,
      sources: DocumentLocation[] = [],
    ) {
      const existing = messages.get(conversationId) ?? [];
      const id = randomUUID();
      messageSources.set(id, sources);
      messages.set(conversationId, [
        ...existing, { ...message, id, created_at: new Date().toISOString() },
      ]);
    },
    addAnnotation(documentId: string, content: string, sources: DocumentLocation[] = []) {
      const id = randomUUID();
      annotations.set(id, {
        id, document_id: documentId, message_id: null, content, sources, created_at: new Date().toISOString(),
      });
    },
    delayPositionSave(id: string) {
      const gate = Promise.withResolvers<void>();
      positionDelays.set(id, gate.promise);
      return { started: () => savingPositions.has(id), release: () => gate.resolve() };
    },
    addFile(title: string, fileType: "pdf" | "text", bytes: Buffer, created = new Date().toISOString()) {
      const id = randomUUID();
      library.set(id, {
        id, title, file_type: fileType, file_size: bytes.byteLength, upload_status: "available",
        reading_position: null, created_at: created, updated_at: created,
      });
      readerFiles.set(id, bytes);
      return id;
    },
    async authenticate(context: BrowserContext, expiresIn = 3600) {
      const session = issueSession(expiresIn, "fixture-refresh-token");
      currentAccessToken = session.access_token;
      await context.addCookies([{
        name: "sb-127-auth-token",
        value: `base64-${encode(session)}`,
        url: appOrigin,
        httpOnly: true,
        sameSite: "Lax",
      }]);
    },
  };
}

export const test = base.extend<{ backend: ReturnType<typeof createBackend> }>({
  backend: async ({}, use) => {
    const backend = createBackend();
    await new Promise<void>((resolve, reject) => {
      backend.server.once("error", reject);
      backend.server.listen(3101, "127.0.0.1", resolve);
    });
    try {
      await use(backend);
    } finally {
      await new Promise<void>((resolve, reject) => {
        backend.server.close((error) => error ? reject(error) : resolve());
      });
    }
  },
});

export { expect } from "@playwright/test";
