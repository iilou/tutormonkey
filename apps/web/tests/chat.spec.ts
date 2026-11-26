import { expect, test } from "./document-fixture";
import { createPdfFixture } from "./pdf-fixture";

test("chat loads lazily and manages persistent conversations while the PDF remains usable", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  backend.setModels([
    { id: "fixture-a", label: "Fixture A", tier: "Economy" },
    { id: "fixture-b", label: "Fixture B", tier: "General purpose" },
  ]);
  backend.failNextConversationListing();
  const id = backend.addFile("Chat PDF.pdf", "pdf", createPdfFixture("Page one passage", "Page two passage"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dashboard/documents/${id}`);
  const pdf = page.getByRole("region", { name: "PDF page" });
  await expect(pdf.getByText("Page one passage")).toBeVisible();

  await page.getByRole("button", { name: "Open chat" }).click();
  const chat = page.getByRole("complementary", { name: "Document chat" });
  await expect(chat.getByRole("alert")).toContainText("Couldn’t load conversations.");
  const preview = chat.getByRole("region", { name: "Context preview" });
  await expect(preview).toContainText("Current page · Page 1");
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(preview).toContainText("Current page · Page 2");
  await expect(preview).toContainText("Page two passage");
  await expect(preview).not.toContainText("Page one passage");
  await pdf.getByText("Page two passage").evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  await page.getByRole("button", { name: "Capture selection" }).click();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(preview.getByRole("button", { name: "Remove selection 1 from Page 2" })).toBeVisible();
  const selection = preview.locator("details");
  const selectionToggle = selection.locator("summary");
  const selectionText = selection.getByText("Page two passage", { exact: true });
  await expect(selectionText).toBeHidden();
  await selectionToggle.click();
  await expect(selectionText).toBeVisible();
  await selectionToggle.press("Enter");
  await expect(selectionText).toBeHidden();
  await expect(preview).toContainText("Page two passage");
  await preview.getByRole("button", { name: "Remove selection 1 from Page 2" }).click();
  await expect(preview).toContainText("Current page · Page 1");
  await page.getByRole("button", { name: "Next page" }).click();
  await chat.getByRole("button", { name: "Retry conversations" }).click();
  await expect(chat.getByText("No conversations yet.")).toBeVisible();
  const model = chat.getByRole("combobox", { name: "Model" });
  await model.selectOption("fixture-b");

  async function create(title: string) {
    await chat.getByRole("button", { name: "New conversation" }).click();
    await chat.getByRole("textbox", { name: "Conversation title" }).fill(title);
    await chat.getByRole("button", { name: "Create conversation" }).click();
    await expect(chat.getByRole("combobox", { name: "Conversation", exact: true }).locator("option:checked"))
      .toHaveText(title);
    await expect(chat.getByText("No messages yet.")).toBeVisible();
  }

  await create("First conversation");
  const select = chat.getByRole("combobox", { name: "Conversation", exact: true });
  const firstId = await select.inputValue();
  backend.addMessage(firstId, { role: "assistant", content: "<b>Saved partial answer</b>", status: "cancelled" });
  await create("Second conversation");
  await select.selectOption(firstId);
  const history = chat.getByRole("list", { name: "Conversation history" });
  await expect(history.getByText("<b>Saved partial answer</b>")).toBeVisible();
  await expect(history.getByText("Assistant · Interrupted")).toBeVisible();
  await expect(history.locator("b")).toHaveCount(0);
  await chat.getByRole("button", { name: "Rename conversation" }).click();
  await chat.getByRole("textbox", { name: "Conversation title" }).fill("Updated first conversation");
  await chat.getByRole("button", { name: "Save title" }).click();
  await expect(select.locator("option:checked")).toHaveText("Updated first conversation");

  await page.getByRole("button", { name: "Close chat" }).click();
  await expect(chat).toBeHidden();
  await expect(pdf.getByText("Page two passage")).toBeVisible();
  await page.getByRole("button", { name: "Open chat" }).click();
  await expect(model).toHaveValue("fixture-b");
  await expect(history).toBeVisible();
  await expect.poll(() => backend.position(id)).toEqual({ page: 2 });

  await page.reload();
  await page.getByRole("button", { name: "Open chat" }).click();
  await select.selectOption(firstId);
  await expect(select.locator("option:checked")).toHaveText("Updated first conversation");
  await expect(history.getByText("<b>Saved partial answer</b>")).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await chat.getByRole("button", { name: "Delete conversation" }).click();
  await expect(select.locator("option")).toHaveCount(1);
  await expect(select.locator("option:checked")).toHaveText("Second conversation");
  await expect(pdf.getByText("Page two passage")).toBeVisible();
});

test("text context follows the reader and selected passages replace the bounded excerpt", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const text = "😀<b>alpha</b> beta\n" + "A longer line for the reader.\n".repeat(240);
  const id = backend.addFile("Chat text.txt", "text", Buffer.from(text));
  await page.setViewportSize({ width: 800, height: 750 });
  await page.goto(`/dashboard/documents/${id}`);
  await page.getByRole("button", { name: "Open chat" }).click();
  const chat = page.getByRole("complementary", { name: "Document chat" });
  const preview = chat.getByRole("region", { name: "Context preview" });
  await expect(chat.getByRole("combobox", { name: "Model" })).toHaveText("No models available");
  await expect(preview.getByText("Current excerpt · Text offsets 0–2000")).toBeVisible();
  await expect(preview.locator("b")).toHaveCount(0);
  const region = page.getByRole("region", { name: "Text document" });
  const pre = region.locator("pre");
  const capture = page.getByRole("button", { name: "Capture selection" });

  async function select(start: number, end: number) {
    await pre.evaluate((node, [from, to]) => {
      const selection = window.getSelection()!;
      const range = document.createRange();
      range.setStart(node.firstChild!, from);
      range.setEnd(node.firstChild!, to);
      selection.removeAllRanges();
      selection.addRange(range);
    }, [start, end]);
    await capture.click();
  }

  await select(2, 14);
  await select(15, 19);
  await expect(preview.getByRole("button", { name: /Remove selection/ })).toHaveCount(2);
  await expect(preview.getByText("Current excerpt", { exact: false })).toHaveCount(0);
  await expect(preview).toContainText("Text offsets 2–14");
  await expect(preview).toContainText("Text offsets 15–19");
  await select(15, 19);
  await expect(page.getByText("This selection is already in the chat context.")).toBeVisible();
  await select(0, 6_000);
  await expect(page.getByText(/chat selection limit is reached/)).toBeVisible();
  await expect(preview.getByRole("button", { name: /Remove selection/ })).toHaveCount(2);

  await region.evaluate((element) => { element.scrollTop = 550; });
  await expect.poll(() => backend.position(id)).toEqual({ offset: expect.any(Number) });
  await preview.getByRole("button", { name: "Remove selection 1 from Text offsets 2–14" }).click();
  await preview.getByRole("button", { name: "Remove selection 1 from Text offsets 15–19" }).click();
  await expect(preview.getByText(/Current excerpt · Text offsets [1-9]\d*–\d+/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(800);
});

test("opening the desktop chat keeps the text reader near its current passage", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const text = Array.from({ length: 120 }, (_, index) =>
    `Paragraph ${index} ${"Content with enough words to wrap at narrower widths. ".repeat(4)}\n`,
  ).join("");
  const id = backend.addFile("Wrapped text.txt", "text", Buffer.from(text));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/dashboard/documents/${id}`);
  const reader = page.getByRole("region", { name: "Text document" });
  await reader.evaluate((element) => { element.scrollTop = 2_200; });
  await expect.poll(() => backend.position(id)).toEqual({ offset: expect.any(Number) });
  const position = backend.position(id);
  if (!position || !("offset" in position)) throw new Error("Missing text position");
  const paragraph = text.slice(position.offset).match(/Paragraph \d+/)?.[0];
  expect(paragraph).toBeTruthy();
  await page.getByRole("button", { name: "Open chat" }).click();
  const passage = page.getByRole("region", { name: "Context preview" });
  await expect(passage).toContainText(paragraph!);
  const width = await reader.evaluate((element) => element.clientWidth);
  const handle = page.getByRole("separator", { name: "Resize document tools" });
  await handle.focus();
  await handle.press("End");
  await expect.poll(() => reader.evaluate((element) => element.clientWidth)).toBeLessThan(width);
  await expect(passage).toContainText(paragraph!);
  expect(backend.position(id)).toEqual(position);
  await page.getByRole("button", { name: "Close chat" }).click();
  await expect.poll(() => reader.evaluate((element) => Math.abs(element.scrollTop - 2_200))).toBeLessThan(30);
});

test("saved annotations survive conversation deletion and reopen their supplied PDF page", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const id = backend.addFile("Annotate.pdf", "pdf", createPdfFixture("Opening page", "Supplied page"));
  await page.goto(`/dashboard/documents/${id}`);
  const open = page.getByRole("button", { name: "Open chat" });
  await open.click();
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByRole("textbox", { name: "Conversation title" }).fill("Saved answer");
  await page.getByRole("button", { name: "Create conversation" }).click();
  const conversation = page.getByRole("combobox", { name: "Conversation", exact: true });
  await expect(page.getByText("No messages yet.")).toBeVisible();
  const conversationId = await conversation.inputValue();
  backend.addMessage(conversationId, {
    role: "assistant", status: "completed", content: "<b>Keep this reply</b>",
  }, [{ kind: "pdf", page: 2 }, { kind: "pdf", page: 2 }]);
  backend.addMessage(conversationId, {
    role: "assistant", status: "cancelled", content: "Partial reply",
  });

  await page.reload();
  await open.click();
  const save = page.getByRole("button", { name: "Save as annotation", exact: true });
  await expect(save).toHaveCount(1);
  await save.click();
  await expect(page.getByRole("button", { name: "Saved as annotation" })).toBeDisabled();
  const chat = page.getByRole("tab", { name: "Chat", exact: true });
  const annotations = page.getByRole("tab", { name: "Annotations" });
  await chat.focus();
  await chat.press("ArrowRight");
  await expect(annotations).toBeFocused();
  const panel = page.getByRole("tabpanel", { name: "Annotations" });
  await expect(panel.getByRole("heading", { name: "Saved annotations" })).toBeVisible();
  await expect(panel.getByText("<b>Keep this reply</b>")).toBeVisible();
  await expect(panel.locator("b")).toHaveCount(0);
  await expect(page.getByRole("spinbutton", { name: "Page" })).toHaveValue("1");

  await chat.click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete conversation" }).click();
  await expect(page.getByText("No conversations yet.")).toBeVisible();
  await page.reload();
  await open.click();
  await annotations.click();
  await expect(panel.getByText("<b>Keep this reply</b>")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Page 2" })).toHaveCount(1);
  await page.getByRole("button", { name: "Next page" }).click();
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect.poll(() => backend.position(id)).toEqual({ page: 1 });
  await panel.getByRole("button", { name: "Page 2" }).click();
  const pdf = page.getByRole("region", { name: "PDF page" });
  await expect(pdf.getByText("Supplied page")).toBeVisible();
  await expect(pdf).toBeFocused();
  const returnToReading = page.getByRole("button", { name: "Return to reading position" });
  await returnToReading.click();
  await expect(pdf.getByText("Opening page")).toBeVisible();
  await expect(returnToReading).toBeHidden();
  await panel.getByRole("button", { name: "Page 2" }).click();
  await expect(pdf.getByText("Supplied page")).toBeVisible();
  await page.reload();
  await expect(pdf.getByText("Opening page")).toBeVisible();
  await open.click();
  await annotations.click();
  page.once("dialog", (dialog) => dialog.accept());
  await panel.getByRole("button", { name: "Delete annotation" }).click();
  await expect(panel.getByText("No saved annotations.")).toBeVisible();
});

test("returning from a text source restores the passage without moving the saved position", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  const lines = Array.from({ length: 180 }, (_, index) => `Paragraph ${index} — synthetic reader text.\n`);
  const text = lines.join("");
  const start = text.indexOf(lines[140]);
  const earlier = text.indexOf(lines[95]);
  const id = backend.addFile("Text annotation.txt", "text", Buffer.from(text));
  backend.addAnnotation(id, "Source passages", [
    { kind: "text", start, end: start + lines[140].length },
    { kind: "text", start: earlier, end: earlier + lines[95].length },
  ]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/dashboard/documents/${id}`);
  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByRole("tab", { name: "Annotations" }).click();
  const reader = page.getByRole("region", { name: "Text document" });
  await reader.evaluate((element) => { element.scrollTop = 900; });
  await expect.poll(() => backend.position(id)).toEqual({ offset: expect.any(Number) });
  const origin = backend.position(id);
  const source = page.getByRole("button", { name: new RegExp(`Text offsets ${start}–`) });
  const earlierSource = page.getByRole("button", { name: new RegExp(`Text offsets ${earlier}–`) });
  const scrollTop = () => reader.evaluate((element) => element.scrollTop);
  const returnToReading = page.getByRole("button", { name: "Return to reading position" });
  await source.click();
  await expect.poll(scrollTop).toBeGreaterThan(2_400);
  await expect(reader).toBeFocused();
  await earlierSource.click();
  await expect.poll(scrollTop).toBeLessThan(2_400);
  await expect.poll(scrollTop).toBeGreaterThan(1_500);
  await returnToReading.click();
  await expect.poll(async () => Math.abs(await scrollTop() - 900)).toBeLessThan(30);
  await expect(returnToReading).toBeHidden();
  await source.click();
  await expect.poll(scrollTop).toBeGreaterThan(2_400);
  await page.reload();
  await expect.poll(async () => Math.abs(await scrollTop() - 900)).toBeLessThan(30);
  expect(backend.position(id)).toEqual(origin);
});

test("chat streams a frozen PDF context and reloads the completed reply", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  backend.setModels([
    { id: "fixture-local", label: "Local model", provider: "Ollama", local: true, tier: "Free local testing" },
    { id: "fixture", label: "Fixture model", provider: "Fixture provider", tier: "Economy" },
  ]);
  const finish = backend.holdNextReply();
  const id = backend.addFile("Stream.pdf", "pdf", createPdfFixture("Initial page", "Next page text"));
  await page.goto(`/dashboard/documents/${id}`);
  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByRole("textbox", { name: "Conversation title" }).fill("Streaming");
  await page.getByRole("button", { name: "Create conversation" }).click();
  const preview = page.getByRole("region", { name: "Context preview" });
  const excerpt = preview.getByText("Initial page", { exact: true });
  await expect(preview.getByText("Current page · Page 1")).toBeVisible();
  await expect(excerpt).toBeHidden();
  await preview.getByText("Current page · Page 1").click();
  await expect(excerpt).toBeVisible();
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await expect(page.getByText(/Ollama uses.*matching library passages.*API server/)).toBeVisible();
  const picker = page.getByRole("combobox", { name: "Model", exact: true });
  await expect(picker.locator("optgroup[label='Economy'] option")).toHaveText("Fixture model");
  await expect(picker.locator("optgroup[label='Free local testing'] option")).toHaveText("Local model");
  await picker.selectOption("fixture");
  await expect(page.getByText(/Sending shares.*Fixture provider/)).toBeVisible();
  try {
    await page.getByRole("textbox", { name: "Question" }).fill("Explain this page.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("First 👋", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(preview.getByText("Next page text", { exact: true })).toBeVisible();
    expect(backend.submittedChats).toEqual([{
      key: expect.any(String),
      body: { question: "Explain this page.", model: "fixture", selections: [],
        current: { kind: "pdf", page: 1, text: expect.stringContaining("Initial page") } },
    }]);
  } finally {
    finish();
  }
  await expect(page.getByText("First 👋 and final.", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Open chat" }).click();
  const history = page.getByRole("list", { name: "Conversation history" });
  await expect(history.getByText("First 👋 and final.", { exact: true })).toBeVisible();
  await expect(history.getByText("fixture", { exact: true })).toBeVisible();
  expect(backend.submittedChats).toHaveLength(1);
});

test("Stop closes the upstream request and quota errors leave the reader usable", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  backend.setModels([{ id: "fixture", label: "Fixture model", tier: "Economy" }]);
  const finish = backend.holdNextReply();
  const id = backend.addFile("Chat text.txt", "text", Buffer.from("Continue reading this."));
  await page.goto(`/dashboard/documents/${id}`);
  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByRole("textbox", { name: "Conversation title" }).fill("Cancellation");
  await page.getByRole("button", { name: "Create conversation" }).click();
  const question = page.getByRole("textbox", { name: "Question" });
  const send = page.getByRole("button", { name: "Send", exact: true });
  try {
    await question.fill("Stop this reply.");
    await send.click();
    await expect(page.getByText("First 👋", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect.poll(() => backend.interruptedChats).toBe(1);
    await expect(page.getByText("Assistant · Interrupted")).toBeVisible();
    expect(backend.submittedChats).toHaveLength(1);
  } finally {
    finish();
  }
  backend.setQuotaReached();
  await question.fill("Ask again.");
  await send.click();
  const chat = page.getByRole("complementary", { name: "Document chat" });
  await expect(chat.getByRole("alert")).toContainText("Your daily AI budget is exhausted.");
  await expect(question).toHaveValue("Ask again.");
  await expect(page.getByRole("region", { name: "Text document" })).toContainText("Continue reading this.");
});

test("citations open source documents and survive saving and deleting the conversation", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  backend.setModels([{ id: "fixture-local", label: "Local model", local: true, tier: "Free local testing" }]);
  const origin = backend.addFile("Origin.pdf", "pdf", createPdfFixture("Origin first page", "Origin second page"));
  const pdfSource = backend.addFile("Manual.pdf", "pdf", createPdfFixture("Intro", "Cited valve page"));
  const prefix = "Earlier instructions\n".repeat(160);
  const textSource = backend.addFile("Readings.txt", "text", Buffer.from(prefix + "Cited valve passage\n"));
  const provenance = { index_id: crypto.randomUUID(), chunk_id: crypto.randomUUID() };
  backend.setReplyCitations([
    { ...provenance, source_id: "S1", document_id: pdfSource, title: "Manual.pdf", location: { kind: "pdf", page: 2 } },
    { ...provenance, source_id: "S2", document_id: textSource, title: "Readings.txt",
      location: { kind: "text", start: prefix.length, end: prefix.length + "Cited valve passage".length } },
  ]);
  await page.goto(`/dashboard/documents/${origin}`);
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText("Origin second page", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByRole("textbox", { name: "Conversation title" }).fill("Cross-document evidence");
  await page.getByRole("button", { name: "Create conversation" }).click();
  await page.getByRole("textbox", { name: "Question" }).fill("Where is the valve?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("link", { name: "[S1] Manual.pdf, Page 2" }).click();
  await expect(page.getByText("Cited valve page", { exact: true })).toBeVisible();
  expect(backend.position(pdfSource)).toBeNull();
  await page.goBack();
  await expect(page.getByText("Origin second page", { exact: true })).toBeVisible();
  const open = page.getByRole("button", { name: "Open chat" });
  if (await open.isVisible()) await open.click();
  await page.getByRole("button", { name: "Save as annotation", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved as annotation" })).toBeDisabled();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete conversation" }).click();
  await expect(page.getByText("No conversations yet.")).toBeVisible();
  await page.getByRole("tab", { name: "Annotations" }).click();
  await page.getByRole("link", { name: /\[S2\] Readings\.txt, Text offsets/ }).click();
  await expect(page).toHaveURL(new RegExp(`/documents/${textSource}\\?sourceStart=${prefix.length}`));
  await expect(page.getByRole("button", { name: "Return to reading position" })).toBeVisible();
  expect(backend.position(textSource)).toBeNull();
});

test("library search fallback appears without interrupting the reply", async ({ page, context, backend }) => {
  await backend.authenticate(context);
  backend.setModels([{ id: "fixture-local", label: "Local model", provider: "Ollama", local: true, tier: "Free local testing" }]);
  backend.setRetrievalNotice("Library search is unavailable. Using the reader context.");
  const id = backend.addFile("Notes.txt", "text", Buffer.from("A visible passage."));
  await page.goto(`/dashboard/documents/${id}`);
  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByRole("textbox", { name: "Conversation title" }).fill("Local search");
  await page.getByRole("button", { name: "Create conversation" }).click();
  await page.getByRole("textbox", { name: "Question" }).fill("Explain this passage.");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Library search is unavailable" })).toBeVisible();
  await expect(page.getByText("First 👋 and final.", { exact: true })).toBeVisible();
});

test("an interrupted chat keeps history and blocks Send until the accepted reply is reconciled", async ({
  page, context, backend,
}) => {
  await backend.authenticate(context);
  backend.setModels([{ id: "fixture", label: "Fixture model", tier: "Economy" }]);
  const id = backend.addFile("Interrupted chat.txt", "text", Buffer.from("Synthetic text."));
  const created_at = new Date().toISOString();
  const prior = { id: "previous", role: "assistant", content: "Earlier answer", status: "completed", created_at };
  const savedQuestion = { id: "question", role: "user", content: "First question", status: "completed", created_at };
  const reply = { id: "reply", role: "assistant", content: "", status: "streaming", created_at };
  let history: "initial" | "error" | "streaming" | "terminal" = "initial";
  const refreshStarted = Promise.withResolvers<void>();
  const releaseRefresh = Promise.withResolvers<void>();
  await page.route("**/api/conversations/*/messages", async (route) => {
    switch (history) {
      case "initial":
        await route.fulfill({ json: [prior] });
        break;
      case "error":
        refreshStarted.resolve();
        await releaseRefresh.promise;
        await route.fulfill({ status: 502, json: { code: "unavailable", detail: "Fixture error" } });
        break;
      case "streaming":
        await route.fulfill({ json: [prior, savedQuestion, reply] });
        break;
      case "terminal":
        await route.fulfill({ json: [prior, savedQuestion, { ...reply, content: "Saved partial reply", status: "cancelled" }] });
        break;
    }
  });
  await page.route("**/api/conversations/*/messages/stream", (route) => route.fulfill({
    contentType: "text/event-stream",
    body: 'event: start\ndata: {"message_id":"reply","status":"running"}\n\nevent: delta\ndata: {"text":"Partial reply"}\n\n',
  }));
  await page.goto(`/dashboard/documents/${id}`);
  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByRole("button", { name: "New conversation" }).click();
  await page.getByRole("textbox", { name: "Conversation title" }).fill("Recovery");
  await page.getByRole("button", { name: "Create conversation" }).click();
  const question = page.getByRole("textbox", { name: "Question" });
  const send = page.getByRole("button", { name: "Send", exact: true });
  const messages = page.getByRole("list", { name: "Conversation history" });
  await expect(messages.getByText("Earlier answer")).toBeVisible();
  await question.fill("First question");
  history = "error";
  await send.click();
  try {
    await refreshStarted.promise;
    await question.fill("Second question");
    await expect(send).toBeDisabled();
  } finally {
    releaseRefresh.resolve();
  }
  const retry = page.getByRole("button", { name: "Retry messages" });
  await expect(retry).toBeVisible();
  await expect(messages.getByText("Earlier answer")).toBeVisible();
  await expect(messages.getByText("Partial reply", { exact: true })).toBeVisible();
  await expect(send).toBeDisabled();

  history = "streaming";
  const refresh = page.waitForResponse((response) => response.url().endsWith("/messages") && response.ok());
  await retry.click();
  await refresh;
  await expect(messages.getByText("First question")).toHaveCount(1);
  await expect(messages.getByText("Partial reply", { exact: true })).toBeVisible();
  await expect(send).toBeDisabled();

  history = "terminal";
  await expect(messages.getByText("Saved partial reply")).toBeVisible();
  await expect(send).toBeEnabled();
  await expect(question).toHaveValue("Second question");
});
