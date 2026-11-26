import { appOrigin, expect, test } from "./document-fixture";

test("the home page links to sign-in or the dashboard based on the session", async ({ page, context, backend }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);

  await backend.authenticate(context);
  await page.close();
  const newTab = await context.newPage();
  await newTab.goto("/");
  await expect(newTab).toHaveURL(`${appOrigin}/`);
  await expect(newTab.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  await newTab.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(newTab).toHaveURL(`${appOrigin}/dashboard`);
});

test("Google OAuth restores a refreshed session and signs out", async ({ page, context, backend }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  const unsigned = await page.request.get("/api/documents/example/content-url");
  expect(unsigned.status()).toBe(401);
  expect(await unsigned.json()).toEqual({
    code: "unauthorized",
    detail: "Authentication required",
  });

  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Your reading space" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("No saved reading progress yet.")).toBeVisible();
  expect(backend.refreshed).toBe(1);
  expect(backend.apiCalls).toBe(1);
  const sessionCookie = (await context.cookies()).find((cookie) => cookie.name.endsWith("-auth-token"));
  expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.reload();
  await expect(page.getByText("No saved reading progress yet.")).toBeVisible();
  expect(backend.refreshed).toBe(1);
  expect(backend.apiCalls).toBe(2);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(backend.signedOut).toBe(1);
  expect((await context.cookies()).some((cookie) => cookie.name.endsWith("-auth-token"))).toBe(false);
  await page.goto("/library");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a failed OAuth callback gives a retry message on the app origin", async ({ page }) => {
  await page.goto("/auth/callback?error=access_denied&next=https%3A%2F%2Fexample.com");
  await expect(page).toHaveURL(`${appOrigin}/sign-in?error=oauth`);
  await expect(page.getByRole("status")).toHaveText("Google sign-in didn’t finish. Try again.");
});

test("an expired session that cannot refresh cannot open the library", async ({ page, context, backend }) => {
  await backend.authenticate(context, -60);
  await page.goto("/library");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your library" })).toHaveCount(0);
});
