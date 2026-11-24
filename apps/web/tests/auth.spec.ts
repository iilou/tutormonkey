import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { expect, test } from "@playwright/test";

const appOrigin = "http://127.0.0.1:3100";
const authOrigin = "http://127.0.0.1:3101";
const subject = "1bffdd23-b96c-48bd-8a46-ebb943dd8eb2";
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

  const authorized = currentAccessToken && request.headers.authorization === `Bearer ${currentAccessToken}`;
  if (url.pathname === "/auth/session" && authorized) {
    apiCalls++;
    json(response, 200, { user_id: subject });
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

test("a Google PKCE session refreshes, survives reload, and signs out", async ({ page, context }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Document uploads aren’t available yet.")).toBeVisible();
  expect(refreshed).toBe(1);
  expect(apiCalls).toBe(1);
  const sessionCookie = (await context.cookies()).find((cookie) => cookie.name.endsWith("-auth-token"));
  expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.reload();
  await expect(page.getByText("Document uploads aren’t available yet.")).toBeVisible();
  expect(refreshed).toBe(1);
  expect(apiCalls).toBe(2);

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
