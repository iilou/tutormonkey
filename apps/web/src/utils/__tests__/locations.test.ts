import { paths } from "@/config/paths";

import {
  locationKindFor,
  parseConversationId,
  parseSourceLocation,
} from "../locations";

test("reads a PDF page from the URL", () => {
  expect(parseSourceLocation({ sourcePage: "4" })).toEqual({ kind: "pdf", page: 4 });
});

test("ignores broken source parameters", () => {
  expect(parseSourceLocation({ sourceStart: "10", sourceEnd: "20" })).toBeNull();
  expect(parseSourceLocation({ sourcePage: "abc" })).toBeNull();
  expect(parseSourceLocation({})).toBeNull();
});

test("builds document links that round-trip", () => {
  const href = paths.document.getHref("doc-1", { kind: "pdf", page: 3 });
  const params = Object.fromEntries(new URL(href, "http://localhost").searchParams);

  expect(href.startsWith("/documents/doc-1?")).toBe(true);
  expect(parseSourceLocation(params)).toEqual({ kind: "pdf", page: 3 });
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

test("builds and reads slide links", () => {
  const href = paths.document.getHref("doc-1", { kind: "slide", slide: 2 });

  expect(href).toBe("/documents/doc-1?sourceSlide=2");
  expect(parseSourceLocation({ sourceSlide: "2" })).toEqual({ kind: "slide", slide: 2 });
  expect(parseSourceLocation({ sourceSlide: "0" })).toBeNull();
});

test("maps each file type to its location kind", () => {
  expect(locationKindFor("pdf")).toBe("pdf");
  expect(locationKindFor("slides")).toBe("slide");
});
