import { expect, test } from "./document-fixture";

test("uploads show progress, support retry, and display validation errors", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  await page.goto("/library");
  const disclosure = page.getByRole("button", { name: "Upload document" });
  const file = page.getByLabel("Choose a PDF or text file");
  const upload = page.getByRole("button", { name: "Upload", exact: true });
  await expect(file).toBeHidden();
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await expect(disclosure).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(file).toBeFocused();
  await file.setInputFiles({ name: "retry.txt", mimeType: "text/plain", buffer: Buffer.from("Notes") });
  await upload.click();
  await expect(page.getByRole("progressbar", { name: "Upload progress" })).toBeVisible();
  await expect(upload).toBeDisabled();
  await expect(page.getByText("The upload didn’t finish. Try again.")).toBeVisible();
  const interrupted = page.getByRole("listitem").filter({ hasText: "retry.txt" });
  await expect(interrupted.getByText("Pending", { exact: true })).toBeVisible();
  await interrupted.getByRole("button", { name: "Check upload" }).click();
  await expect(interrupted.getByText("The file has not reached storage. Upload it again.")).toBeVisible();
  await upload.click();
  await expect(page.getByText("Upload complete.")).toBeVisible();
  await expect(interrupted.getByText("Available", { exact: true })).toHaveCount(1);

  await file.setInputFiles({
    name: "invalid.bin", mimeType: "application/octet-stream", buffer: Buffer.from([0, 1]),
  });
  await upload.click();
  await expect(page.getByText("Use a PDF or readable UTF-8 text file.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "invalid.bin" })
    .getByText("Failed", { exact: true })).toBeVisible();
});
