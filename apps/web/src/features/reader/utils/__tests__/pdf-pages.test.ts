import { growthAboveSpot, pageOfNode, pagesToMount, pickVisiblePage } from "../pdf-pages";

test("picks the page with the largest visible share", () => {
  const ratios = new Map([[3, 0.2], [4, 0.9], [5, 0.1]]);
  expect(pickVisiblePage(ratios)).toBe(4);
});

test("picks the earlier page on a tie", () => {
  const ratios = new Map([[7, 0.5], [6, 0.5]]);
  expect(pickVisiblePage(ratios)).toBe(6);
});

test("has no visible page when nothing is on screen", () => {
  expect(pickVisiblePage(new Map())).toBeNull();
  expect(pickVisiblePage(new Map([[2, 0]]))).toBeNull();
});

test("mounts nearby pages around the visible ones", () => {
  expect(pagesToMount(new Set([5, 6]), 20)).toEqual(new Set([3, 4, 5, 6, 7, 8]));
});

test("keeps the mounted pages inside the document", () => {
  expect(pagesToMount(new Set([1]), 3)).toEqual(new Set([1, 2, 3]));
  expect(pagesToMount(new Set([10]), 10, 1)).toEqual(new Set([9, 10]));
});

test("finds the page that holds a node", () => {
  document.body.innerHTML = `<div data-page="4"><span><b id="word">hi</b></span></div>`;
  const text = document.getElementById("word")!.firstChild!;
  expect(pageOfNode(text)).toBe(4);
});

test("finds no page for a node outside the pages", () => {
  document.body.innerHTML = `<p id="loose">hi</p>`;
  expect(pageOfNode(document.getElementById("loose")!.firstChild!)).toBeNull();
});

test("only pages above the current one push it down", () => {
  expect(growthAboveSpot([2, 2, 2], [1, 3, 5], { page: 3, offset: 0 })).toBe(0);
  expect(growthAboveSpot([2, 2, 2], [1, 3, 5], { page: 2, offset: 0 })).toBe(-1);
  expect(growthAboveSpot([2, 2, 2], [1, 3, 5], { page: 1, offset: 0 })).toBe(0);
});

test("a spot halfway down a page moves by half of that page's growth", () => {
  expect(growthAboveSpot([2, 2, 2], [1, 3, 5], { page: 3, offset: 0.5 })).toBe(1.5);
});
