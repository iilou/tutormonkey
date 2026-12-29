import { measureOffset, PAGE_GAP, scrollToOffset } from "../page-spot";

const HEADER = 56;

function layOut({ pageTop, pageHeight }: { pageTop: number; pageHeight: number }) {
  const viewport = document.createElement("div");
  viewport.style.scrollPaddingTop = `${HEADER}px`;
  const page = document.createElement("div");
  viewport.append(page);
  document.body.append(viewport);
  viewport.getBoundingClientRect = () => new DOMRect(0, 0, 400, 800);
  page.getBoundingClientRect = () => new DOMRect(0, pageTop - viewport.scrollTop, 400, pageHeight);
  return { viewport, page };
}

afterEach(() => document.body.replaceChildren());

test("offset zero puts the page just below the header", () => {
  const { viewport, page } = layOut({ pageTop: 5000, pageHeight: 1000 });

  scrollToOffset(viewport, page, 0);

  expect(viewport.scrollTop).toBe(5000 - HEADER - PAGE_GAP);
});

test("a spot measured on one screen lands on the same line of a smaller page", () => {
  const laptop = layOut({ pageTop: 5000, pageHeight: 1000 });
  laptop.viewport.scrollTop = 5320;
  const offset = measureOffset(laptop.viewport, laptop.page);
  const phone = layOut({ pageTop: 2500, pageHeight: 500 });

  scrollToOffset(phone.viewport, phone.page, offset);

  expect(offset).toBeCloseTo(0.4);
  expect(phone.viewport.scrollTop).toBe(2500 + 200 - HEADER - PAGE_GAP);
});

test("a page that has no size yet is at offset zero", () => {
  const { viewport, page } = layOut({ pageTop: 0, pageHeight: 0 });

  expect(measureOffset(viewport, page)).toBe(0);
});
