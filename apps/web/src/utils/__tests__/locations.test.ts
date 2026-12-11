import { paths } from "@/config/paths";

import {
  locationKindFor,
  locationLabel,
  parseConversationId,
  parseSourceLocation,
  readingPositionLabel,
  shortLocationLabel,
} from "../locations";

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

test("reads the conversation from the URL", () => {
  expect(parseConversationId({ conversation: "conv-1" })).toBe("conv-1");
  expect(parseConversationId({ conversation: ["conv-1", "conv-2"] })).toBe("conv-1");
  expect(parseConversationId({ conversation: "" })).toBeNull();
  expect(parseConversationId({})).toBeNull();
});

test("builds document links that keep the conversation", () => {
  const href = paths.document.getHref("doc-1", { kind: "pdf", page: 2 }, "conv-1");

  expect(href).toBe("/documents/doc-1?sourcePage=2&conversation=conv-1");
  expect(paths.document.getHref("doc-1")).toBe("/documents/doc-1");
});

test("labels locations and reading positions", () => {
  expect(locationLabel({ kind: "pdf", page: 2 })).toBe("Page 2");
  expect(readingPositionLabel({ page: 46 })).toBe("page 46");
  expect(readingPositionLabel({ offset: 1200 })).toBe("offset 1,200");
  expect(readingPositionLabel(null)).toBe("no saved position");
});

test("shortens PDF pages and keeps text ranges whole", () => {
  expect(shortLocationLabel({ kind: "pdf", page: 8 })).toBe("P8");
  expect(shortLocationLabel({ kind: "text", start: 1, end: 5 })).toBe(locationLabel({ kind: "text", start: 1, end: 5 }));
});

test("labels slides", () => {
  expect(locationLabel({ kind: "slide", slide: 4 })).toBe("Slide 4");
  expect(shortLocationLabel({ kind: "slide", slide: 4 })).toBe("S4");
  expect(readingPositionLabel({ slide: 1200 })).toBe("slide 1,200");
});

test("builds and reads slide links", () => {
  const href = paths.document.getHref("doc-1", { kind: "slide", slide: 2 });

  expect(href).toBe("/documents/doc-1?sourceSlide=2");
  expect(parseSourceLocation({ sourceSlide: "2" })).toEqual({ kind: "slide", slide: 2 });
  expect(parseSourceLocation({ sourceSlide: "0" })).toBeNull();
});

test("maps each file type to its location kind", () => {
  expect(locationKindFor("pdf")).toBe("pdf");
  expect(locationKindFor("text")).toBe("text");
  expect(locationKindFor("slides")).toBe("slide");
});
