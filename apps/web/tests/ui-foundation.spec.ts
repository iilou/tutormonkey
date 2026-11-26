import { expect, test } from "@playwright/test";

test("keyboard users can skip navigation and reach sign-in from the library link", async ({ page }) => {
  await page.goto("/");

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const libraryLink = page.getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Library" });
  await libraryLink.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByLabel("Theme")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("theme follows the system and saves a manual preference", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/sign-in");

  const theme = page.getByLabel("Theme");
  await expect(theme).toHaveValue("system");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(25, 25, 25)");

  await theme.selectOption("light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(252, 251, 248)");
  await page.reload();
  await expect(theme).toHaveValue("light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(252, 251, 248)");

  await theme.selectOption("dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(25, 25, 25)");
  await theme.selectOption("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(252, 251, 248)");
});

test("headings and controls use the locally served design fonts", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/sign-in");

  const heading = page.getByRole("heading", { name: "Sign in" });
  const theme = page.getByLabel("Theme");
  const signIn = page.getByRole("button", { name: "Continue with Google" });
  await expect(theme).toBeEnabled();
  await expect(heading).toHaveCSS("font-family", /lora/i);
  await expect(theme).toHaveCSS("font-family", /inter/i);
  await expect(signIn).toHaveCSS("background-color", "rgb(69, 99, 72)");
  const loadedFonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts, (face) => face.status === "loaded" ? face.family : "");
  });
  expect(loadedFonts).toEqual(expect.arrayContaining([expect.stringMatching(/inter/i), expect.stringMatching(/lora/i)]));

  await theme.click();
  await expect(theme).toBeFocused();
  await expect(theme).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Library" }).focus();
  await page.keyboard.press("Tab");
  await expect(theme).toBeFocused();
  await expect(theme).toHaveCSS("outline-style", "none");
  await expect(theme).toHaveCSS("box-shadow", /rgb\(69, 99, 72\)/);
});
