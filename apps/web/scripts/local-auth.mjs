import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

import { betterAuth } from "better-auth";
import { toNodeHandler } from "better-auth/node";
import { admin, emailOTP, jwt } from "better-auth/plugins";
import pg from "pg";

const authUrl = new URL(process.env.NEON_AUTH_BASE_URL);
const databaseUrl = new URL(process.env.DATABASE_URL);
for (const url of [authUrl, databaseUrl]) {
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("The local auth server only runs against this machine.");
  }
}

const database = new pg.Pool({ connectionString: databaseUrl.href, options: "-c search_path=neon_auth" });

const auth = betterAuth({
  baseURL: authUrl.origin,
  basePath: authUrl.pathname,
  secret: process.env.NEON_AUTH_COOKIE_SECRET,
  database,
  trustedOrigins: [process.env.NEXT_PUBLIC_APP_URL],
  emailAndPassword: { enabled: true, requireEmailVerification: true },
  emailVerification: { autoSignInAfterVerification: true },
  advanced: { cookiePrefix: "neon-auth", useSecureCookies: true, database: { generateId: "uuid" } },
  plugins: [
    admin(),
    emailOTP({
      sendVerificationOnSignUp: true,
      sendVerificationOTP: async ({ email, otp, type }) => console.log(`${type} code for ${email}: ${otp}`),
    }),
    jwt({
      jwks: { jwksPath: "/.well-known/jwks.json" },
      jwt: {
        issuer: authUrl.origin,
        audience: authUrl.origin,
        definePayload: ({ user }) => ({ ...user, role: "authenticated" }),
      },
    }),
  ],
});

async function waitForDatabase() {
  for (let attempt = 1; attempt <= 60; attempt += 1) {
    try {
      await database.query("select 1");
      return;
    } catch {
      console.log("Waiting for the local database. Is Docker running?");
      await sleep(2000);
    }
  }
  throw new Error("The local database did not start. Run: docker compose -f infra/local/compose.yml up -d");
}

async function createTestAccount() {
  const { LOCAL_TEST_USERNAME: username, LOCAL_TEST_EMAIL: email, LOCAL_TEST_PASSWORD: password } = process.env;
  const existing = await database.query('select 1 from "user" where email = $1', [email]);
  if (existing.rowCount > 0) {
    return;
  }
  const { user } = await auth.api.signUpEmail({ body: { name: username, email, password } });
  await database.query('update "user" set "emailVerified" = true where email = $1', [email]);
  await database.query("insert into public.profiles (user_id, username) select id, $2 from \"user\" where email = $1", [
    user.email,
    username,
  ]);
}

await waitForDatabase();
await createTestAccount();
createServer(toNodeHandler(auth)).listen(Number(authUrl.port), authUrl.hostname, () => {
  console.log(`Local auth is running at ${authUrl.href}`);
});
