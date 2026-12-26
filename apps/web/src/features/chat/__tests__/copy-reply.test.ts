import type { Citation } from "@/types/api";

import { citePages } from "../utils/cited-text";
import { toHtml } from "../utils/copy-reply";

function cite(source_id: string, changes: Partial<Citation> = {}): Citation {
  return {
    source_id,
    document_id: "doc-1",
    display_name: "Graphs.pdf",
    location: { kind: "pdf", page: 272 },
    available: true,
    ...changes,
  };
}

const citations = [
  cite("S1"),
  cite("S2", { location: { kind: "pdf", page: 278 } }),
  cite("S3", { document_id: "doc-2", display_name: "Week_3_notes.pptx", location: { kind: "slide", slide: 4 } }),
  cite("S4", { document_id: null, available: false }),
];

function copyText(content: string, isMarkdown = false) {
  return citePages({ content, citations, openDocumentId: "doc-1", isMarkdown });
}

test("turns citations into pages, naming other documents", () => {
  expect(copyText("Use BFS [[S1]].")).toBe("Use BFS (p. 272).");
  expect(copyText("Both work [[S1]][[S2]] [[S1]].")).toBe("Both work (p. 272; p. 278).");
  expect(copyText("See this [[S3]].")).toBe("See this (Week_3_notes.pptx, slide 4).");
});

test("drops citations with nothing left to point at", () => {
  expect(copyText("Gone [[S4]] and unknown [[S9]].")).toBe("Gone and unknown.");
});

test("keeps formatting as plain HTML, without the app's styles", () => {
  const html = toHtml(copyText("- **BFS** finds paths [[S1]]\n- See [[S3]]", true));

  expect(html).toContain("<li><strong>BFS</strong> finds paths (p. 272)</li>");
  expect(html).toContain("<li>See (Week_3_notes.pptx, slide 4)</li>");
  expect(html).not.toContain("class=");
});

test("keeps the source of a formula", () => {
  expect(toHtml("Cost is \\(V + E\\).")).toContain("V + E");
});
