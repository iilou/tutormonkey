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
  await page.goto("/library");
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
  const toolbar = page.getByRole("group", { name: "PDF controls" });
  await expect(toolbar.locator("..")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const viewportBounds = (await pdf.boundingBox())!;
  const toolbarBounds = (await toolbar.boundingBox())!;
  const canvasBounds = (await pdf.locator("canvas").boundingBox())!;
  expect(toolbarBounds.y + toolbarBounds.height).toBeLessThan(viewportBounds.y + viewportBounds.height);
  expect(toolbarBounds.y).toBeLessThan(canvasBounds.y + canvasBounds.height);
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

  const find = page.getByRole("button", { name: "Find in PDF" });
  await find.click();
  const search = page.getByRole("searchbox", { name: "Find in PDF" });
  await expect(search).toBeFocused();
  await expect(search).toHaveCSS("outline-style", "none");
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
  await search.focus();
  await search.press("Escape");
  await expect(search).toBeHidden();
  await expect(find).toBeFocused();
  await expect.poll(() => page.evaluate(() => CSS.highlights.get("pdf-match")?.size)).toBe(1);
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
  await page.goto("/library");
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
  await page.goto("/library");
  await page.getByRole("link", { name: "Corrupt fixture.pdf" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Couldn’t render this PDF.");
  await page.getByRole("link", { name: "Back to library" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole("link", { name: "Corrupt fixture.pdf" })).toBeVisible();
});

test("a search phrase split across PDF text runs is highlighted", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const id = backend.addFile("Split phrase.pdf", "pdf", createPdfFixture("Second\nlighthouse"));
  await page.goto(`/dashboard/documents/${id}`);
  await page.getByRole("button", { name: "Find in PDF" }).click();
  const search = page.getByRole("searchbox", { name: "Find in PDF" });
  await search.fill("second lighthouse");
  await search.press("Enter");
  await expect(page.getByText("1 matching page")).toBeVisible();
  await expect.poll(() => page.evaluate(() => CSS.highlights.get("pdf-match")?.size)).toBe(1);
});

test("reader tools resize with pointer and keyboard while preserving the visible page", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const id = backend.addFile("Resizable.pdf", "pdf", createPdfFixture("First page", "Second page"));
  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.goto(`/dashboard/documents/${id}`);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  const header = page.getByRole("banner");
  await expect(header).toHaveCSS("height", "56px");
  await page.getByRole("button", { name: "Next page" }).click();
  const reader = page.getByRole("region", { name: "PDF page" });
  await expect(reader.getByText("Second page")).toBeVisible();

  const toggle = header.getByRole("button", { name: /chat/i });
  const panel = page.getByRole("complementary", { name: "Document chat" });
  await expect(panel).toBeHidden();
  await toggle.click();
  const handle = panel.getByRole("separator", { name: "Resize document tools" });
  await expect(panel).toHaveCSS("width", "440px");
  await handle.focus();
  await handle.press("Shift+ArrowLeft");
  await expect(panel).toHaveCSS("width", "520px");
  await handle.press("Home");
  await expect(handle).toHaveAttribute("aria-valuenow", "320");
  await handle.press("End");
  await expect(handle).toHaveAttribute("aria-valuenow", "640");

  const bounds = (await handle.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 70, y, { steps: 3 });
  await page.mouse.up();
  await expect(panel).toHaveCSS("width", "570px");
  await expect(reader.getByText("Second page")).toBeVisible();

  const chatTab = panel.getByRole("tab", { name: "Chat", exact: true });
  const annotationsTab = panel.getByRole("tab", { name: "Annotations" });
  await chatTab.focus();
  await chatTab.press("ArrowRight");
  await expect(annotationsTab).toHaveAttribute("aria-selected", "true");
  await panel.getByRole("button", { name: "Close document tools" }).click();
  await expect(panel).toBeHidden();
  await expect(toggle).toBeFocused();
  await toggle.click();
  await expect(annotationsTab).toHaveAttribute("aria-selected", "true");
  await expect(panel).toHaveCSS("width", "570px");

  await page.setViewportSize({ width: 800, height: 750 });
  await expect(handle).toBeHidden();
  await expect(panel).toHaveCSS("width", "800px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(800);
  await expect(reader.getByText("Second page")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect.poll(() => header.getByRole("heading").evaluate((element) => element.clientWidth)).toBeGreaterThan(70);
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
