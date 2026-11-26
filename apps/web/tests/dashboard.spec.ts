import { appOrigin, expect, test } from "./document-fixture";
import { createPdfFixture } from "./pdf-fixture";

test("the dashboard resumes the latest saved progress and shows only that document's recent annotations", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const pdfId = backend.addFile("Optimization.pdf", "pdf", createPdfFixture("First page", "Saved PDF page"));
  const textId = backend.addFile("Study notes.txt", "text", Buffer.from("Opening notes"));
  backend.addFile("Unread notes.txt", "text", Buffer.from("Unopened"));
  const textSave = await page.request.patch(`/api/documents/${textId}/reading-position`, {
    headers: { Origin: appOrigin }, data: { offset: 5 },
  });
  const pdfSave = await page.request.patch(`/api/documents/${pdfId}/reading-position`, {
    headers: { Origin: appOrigin }, data: { page: 2 },
  });
  expect(textSave.ok()).toBe(true);
  expect(pdfSave.ok()).toBe(true);
  backend.addAnnotation(pdfId, "Old saved explanation");
  backend.addAnnotation(pdfId, "Another explanation");
  backend.addAnnotation(pdfId, "<b>Latest explanation</b>", [{ kind: "pdf", page: 2 }]);
  backend.addAnnotation(textId, "Different document annotation");

  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.goto("/dashboard");
  const resume = page.getByRole("region", { name: "Continue reading" });
  await expect(resume.getByText("Optimization.pdf", { exact: true })).toBeVisible();
  await expect(resume.getByText("Page 2", { exact: true })).toBeVisible();
  const progress = page.getByRole("region", { name: "Recent reading progress" });
  await expect(progress.getByRole("link")).toHaveText([/Optimization\.pdf.*Page 2/, /Study notes\.txt.*Offset 5/]);
  await expect(progress.getByText("Unread notes.txt")).toHaveCount(0);

  const annotations = page.getByRole("region", { name: "Recent annotations" });
  await expect(annotations.getByText("From Optimization.pdf")).toBeVisible();
  await expect(annotations.getByText("<b>Latest explanation</b>", { exact: true })).toBeVisible();
  await expect(annotations.getByText("Another explanation")).toBeVisible();
  await expect(annotations.getByText("Old saved explanation")).toHaveCount(0);
  await expect(annotations.getByText("Different document annotation")).toHaveCount(0);
  expect(backend.annotationReads).toEqual([pdfId]);

  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await resume.getByRole("link", { name: "Resume reading" }).click();
  await expect(page).toHaveURL(`${appOrigin}/dashboard/documents/${pdfId}`);
  await expect(page.getByRole("region", { name: "PDF page" }).getByText("Saved PDF page")).toBeVisible();
  await page.getByRole("link", { name: "Back to library" }).click();
  const nav = page.getByRole("navigation", { name: "Workspace" });
  await expect(nav.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Dashboard" }).click();
  await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
});

test("a failed annotation request leaves the dashboard usable", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const id = backend.addFile("Study notes.txt", "text", Buffer.from("Opening notes"));
  const saved = await page.request.patch(`/api/documents/${id}/reading-position`, {
    headers: { Origin: appOrigin }, data: { offset: 0 },
  });
  expect(saved.ok()).toBe(true);
  const release = backend.holdNextFailedAnnotationListing(id);
  const section = page.getByRole("region", { name: "Recent annotations" });
  try {
    await page.goto("/dashboard", { waitUntil: "commit" });
    await expect(section.getByText("Loading annotations…")).toBeVisible();
    await expect(page.getByRole("link", { name: "Resume reading" })).toBeVisible();
  } finally {
    release();
  }
  await expect(section.getByText("Couldn’t load recent annotations.")).toBeVisible();
  await section.getByRole("button", { name: "Try again" }).click();
  await expect(section.getByText("No saved annotations for this document.")).toBeVisible();
  await page.getByRole("link", { name: "Open library" }).click();
  await expect(page).toHaveURL(/\/library$/);
});

test("the dashboard recovers when the library request fails", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  const release = backend.holdNextFailedListing();
  try {
    await page.goto("/dashboard", { waitUntil: "commit" });
    await expect(page.getByText("Loading dashboard…")).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByText("Couldn’t load your reading space.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No saved reading progress yet.")).toBeVisible();
  expect(backend.annotationReads).toEqual([]);
});
