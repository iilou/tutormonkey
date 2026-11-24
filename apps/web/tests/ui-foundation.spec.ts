import { expect, test } from "@playwright/test";

test("keyboard users can skip navigation and open the library", async ({ page }) => {
  await page.goto("/");

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const libraryLink = page.getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Library" });
  await libraryLink.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(libraryLink).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.getByLabel("Theme")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("theme follows the system and saves a manual preference", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/dashboard");

  const theme = page.getByLabel("Theme");
  await expect(theme).toHaveValue("system");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(25, 25, 25)");

  await theme.selectOption("light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.reload();
  await expect(theme).toHaveValue("light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");

  await theme.selectOption("dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(25, 25, 25)");
  await theme.selectOption("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});
