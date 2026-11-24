import { expect, test } from "./document-fixture";

import { createPdfFixture } from "./pdf-fixture";

test("deletion revokes file access and can be retried after reload", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const pdfId = backend.addFile("Reader fixture.pdf", "pdf", createPdfFixture("Opening page"));
  await page.goto("/dashboard");
  const signed = await page.request.get(`/api/documents/${pdfId}/content-url`);
  const { content_url: oldUrl } = await signed.json();
  expect((await page.request.get(oldUrl)).ok()).toBe(true);
  const forged = await page.request.patch(`/api/documents/${pdfId}/reading-position`, {
    headers: { Origin: "https://wrong.example" }, data: { page: 1 },
  });
  expect(forged.status()).toBe(403);

  const deletePdf = page.getByRole("button", { name: "Delete Reader fixture.pdf" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await deletePdf.click();
  await expect(page.getByRole("link", { name: "Reader fixture.pdf" })).toBeVisible();
  backend.failDeletion(pdfId);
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

