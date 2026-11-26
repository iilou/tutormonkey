import { appOrigin, expect, test } from "./document-fixture";
import { createPdfFixture } from "./pdf-fixture";

test("the library searches and sorts saved metadata and keeps reader links at narrow widths", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const pdfId = backend.addFile("Zeta lecture.pdf", "pdf", createPdfFixture("Opening page"), "2026-01-02T00:00:00Z");
  const textId = backend.addFile("Alpha notes.txt", "text", Buffer.from("Opening notes"), "2026-01-01T00:00:00Z");
  const pdfSave = await page.request.patch(`/api/documents/${pdfId}/reading-position`, {
    headers: { Origin: appOrigin }, data: { page: 1 },
  });
  const textSave = await page.request.patch(`/api/documents/${textId}/reading-position`, {
    headers: { Origin: appOrigin }, data: { offset: 5 },
  });
  expect(pdfSave.ok()).toBe(true);
  expect(textSave.ok()).toBe(true);

  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.goto("/library");
  const nav = page.getByRole("navigation", { name: "Workspace" });
  await expect(nav.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  const documents = page.getByRole("list", { name: "Documents" });
  await expect(documents.getByRole("link")).toHaveText(["Zeta lecture.pdf", "Alpha notes.txt"]);
  await expect(documents.getByText("Page 1", { exact: true })).toBeVisible();
  await expect(documents.getByText("Offset 5", { exact: true })).toBeVisible();

  const sort = page.getByRole("combobox", { name: "Sort documents" });
  await sort.selectOption("title");
  await expect(documents.getByRole("link")).toHaveText(["Alpha notes.txt", "Zeta lecture.pdf"]);
  await sort.selectOption("oldest");
  await expect(documents.getByRole("link")).toHaveText(["Alpha notes.txt", "Zeta lecture.pdf"]);
  const search = page.getByRole("searchbox", { name: "Search documents" });
  await search.fill("  ALPHA  ");
  await expect(documents.getByRole("link")).toHaveText(["Alpha notes.txt"]);
  const fileType = page.getByRole("combobox", { name: "File type" });
  await fileType.selectOption("pdf");
  await expect(page.getByText("No matching documents.")).toBeVisible();
  await search.fill("");
  await expect(documents.getByRole("link")).toHaveText(["Zeta lecture.pdf"]);

  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.getByRole("button", { name: "Upload document" })).toBeVisible();
  await documents.getByRole("link", { name: "Zeta lecture.pdf" }).click();
  await expect(page).toHaveURL(`${appOrigin}/dashboard/documents/${pdfId}`);
  await expect(page.getByRole("link", { name: "Back to library" })).toHaveAttribute("href", "/library");
});

test("the library renders a loading state and recovers from a failed document list", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const release = backend.holdNextFailedListing();
  try {
    await page.goto("/library", { waitUntil: "commit" });
    await expect(page.getByText("Loading library…")).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByText("Couldn’t load your library.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No documents yet.")).toBeVisible();
});
