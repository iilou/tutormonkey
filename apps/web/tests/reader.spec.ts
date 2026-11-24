import { expect, test } from "./document-fixture";
import { createPdfFixture } from "./pdf-fixture";

test("PDF reader recovers, supports keyboard navigation, and restores position", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const pdfId = backend.addFile("Reader fixture.pdf", "pdf", createPdfFixture(
    "Opening page", "Second lighthouse", "Third lighthouse",
  ));
  backend.failDownloads(pdfId, 1);
  backend.delayDownload(pdfId);
  backend.failNextDeletionListing();
  backend.failMetadata(pdfId);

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
  expect(backend.attemptedDownloads(pdfId)).toHaveLength(2);
  expect(new Set(backend.attemptedDownloads(pdfId)).size).toBe(2);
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
  await expect.poll(() => backend.position(pdfId)).toEqual({ page: 2 });
  await expect.poll(() => page.evaluate((id) => sessionStorage.getItem(`tutormonkey:pending-position:${id}`), pdfId)).toBeNull();
  await page.reload();
  await expect(pdf.getByText("Second lighthouse")).toBeVisible();
});

test("text reader preserves and restores a bounded plain-text view", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const text = "A\u{1f642}<b>literal</b>\n\n" + "Another line.\n".repeat(150);
  const textId = backend.addFile("Literal fixture.txt", "text", Buffer.from(text));
  backend.failDownloads(textId, 2);
  await page.goto("/dashboard");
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
    const position = backend.position(textId);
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
});

test("a corrupt PDF keeps the library link available", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  backend.addFile("Corrupt fixture.pdf", "pdf", Buffer.from("%PDF-unreadable"));
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Corrupt fixture.pdf" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Couldn’t render this PDF.");
  await expect(page.getByRole("link", { name: "Back to library" })).toBeVisible();
});

test("a search phrase split across PDF text runs is highlighted", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const id = backend.addFile("Split phrase.pdf", "pdf", createPdfFixture("Second\nlighthouse"));
  await page.goto(`/dashboard/documents/${id}`);
  const search = page.getByRole("searchbox", { name: "Find in PDF" });
  await search.fill("second lighthouse");
  await search.press("Enter");
  await expect(page.getByText("1 matching page")).toBeVisible();
  await expect.poll(() => page.evaluate(() => CSS.highlights.get("pdf-match")?.size)).toBe(1);
});

test("reopening a reader preserves a position queued behind an in-flight save", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const id = backend.addFile("Position fixture.pdf", "pdf", createPdfFixture("First", "Second", "Third"));
  await page.goto(`/dashboard/documents/${id}`);
  const delayed = backend.delayPositionSave(id);
  try {
    const next = page.getByRole("button", { name: "Next page" });
    await next.click();
    await expect.poll(delayed.started).toBe(true);
    await next.click();
    await page.getByRole("link", { name: "Back to library" }).click();
    await page.getByRole("link", { name: "Position fixture.pdf" }).click();
    await expect(page.getByRole("spinbutton", { name: "Page" })).toHaveValue("3");
  } finally {
    delayed.release();
  }
  await expect.poll(() => backend.position(id)).toEqual({ page: 3 });
  expect(backend.overlappingPositionWrites).toBe(false);
});
