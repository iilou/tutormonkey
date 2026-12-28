import { attachNotes, isSlideInRange, showAllNotes, slideExcerpt, slideOfNode } from "../slide-pages";

function makeSlideItem(index: number) {
  document.body.innerHTML = `<div id="viewer"><div data-slide-index="${index}"><div id="box"><b id="word">hi</b></div></div></div>`;
  return document.querySelector<HTMLElement>(`[data-slide-index="${index}"]`)!;
}

function notesBlocks() {
  return document.querySelectorAll<HTMLElement>("[data-slide-notes]");
}

test("reads the slide number from the renderer's zero-based index", () => {
  makeSlideItem(3);
  const text = document.getElementById("word")!.firstChild!;

  expect(slideOfNode(text)).toBe(4);
});

test("has no slide outside a slide item", () => {
  document.body.innerHTML = `<p id="outside">hi</p>`;

  expect(slideOfNode(document.getElementById("outside")!.firstChild!)).toBeNull();
});

test("attaches notes once per render, keeping the latest text", () => {
  const item = makeSlideItem(0);

  attachNotes(item, "First draft", true);
  attachNotes(item, "Say this", true);

  expect(notesBlocks()).toHaveLength(1);
  expect(notesBlocks()[0]).toHaveTextContent("Speaker notesSay this");
});

test("notes text in the block is selectable as the slide's text", () => {
  const item = makeSlideItem(5);
  attachNotes(item, "Say this", true);
  const notesText = Array.from(notesBlocks()[0].querySelectorAll("p")).at(-1)!.firstChild!;

  expect(slideOfNode(notesText)).toBe(6);
});

test("empty notes add no block", () => {
  const item = makeSlideItem(0);

  attachNotes(item, "", true);

  expect(notesBlocks()).toHaveLength(0);
});

test("hidden notes stay in the page but are hidden", () => {
  const item = makeSlideItem(0);

  attachNotes(item, "Say this", false);

  expect(notesBlocks()[0].hidden).toBe(true);
});

test("shows or hides every attached notes block", () => {
  const item = makeSlideItem(0);
  attachNotes(item, "Say this", true);

  showAllNotes(document.getElementById("viewer")!, false);

  expect(notesBlocks()[0].hidden).toBe(true);
});

test("joins slide text then notes and cuts to the limit", () => {
  expect(slideExcerpt(["Title", "Bullet"], "Say this", 100)).toBe("Title\nBullet\n\nNotes:\nSay this");
  expect(slideExcerpt(["Title"], "", 100)).toBe("Title");
  expect(slideExcerpt(["Title"], "Say this", 5)).toBe("Title");
});

test("checks slide numbers against the deck", () => {
  expect(isSlideInRange(1, 30)).toBe(true);
  expect(isSlideInRange(30, 30)).toBe(true);
  expect(isSlideInRange(40, 30)).toBe(false);
  expect(isSlideInRange(0, 30)).toBe(false);
  expect(isSlideInRange(1.5, 30)).toBe(false);
});
