import { paths } from "@/config/paths";

import { locationLabel, parseSourceLocation, readingPositionLabel } from "../locations";

test("reads a PDF page from the URL", () => {
  expect(parseSourceLocation({ sourcePage: "4" })).toEqual({ kind: "pdf", page: 4 });
});

test("reads a text range from the URL", () => {
  expect(parseSourceLocation({ sourceStart: "10", sourceEnd: "20" })).toEqual({ kind: "text", start: 10, end: 20 });
});

test("ignores broken source parameters", () => {
  expect(parseSourceLocation({ sourceStart: "20", sourceEnd: "10" })).toBeNull();
  expect(parseSourceLocation({ sourcePage: "abc" })).toBeNull();
  expect(parseSourceLocation({})).toBeNull();
});

test("builds document links that round-trip", () => {
  const href = paths.document.getHref("doc-1", { kind: "text", start: 3, end: 9 });
  const params = Object.fromEntries(new URL(href, "http://localhost").searchParams);

  expect(href.startsWith("/documents/doc-1?")).toBe(true);
  expect(parseSourceLocation(params)).toEqual({ kind: "text", start: 3, end: 9 });
});

test("labels locations and reading positions", () => {
  expect(locationLabel({ kind: "pdf", page: 2 })).toBe("Page 2");
  expect(readingPositionLabel({ offset: 1200 })).toBe("Offset 1,200");
  expect(readingPositionLabel(null)).toBe("No saved position");
});
