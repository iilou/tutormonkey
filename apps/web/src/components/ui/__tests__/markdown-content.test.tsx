import { render, screen } from "@testing-library/react";

import type { Citation } from "@/types/api";

import { MarkdownContent } from "../markdown-content";

function makeCitation(sourceId: string, page: number): Citation {
  return {
    source_id: sourceId,
    document_id: "doc-1",
    display_name: "Notes",
    location: { kind: "pdf", page },
    available: true,
  };
}

function renderMarkdown(content: string) {
  return render(<MarkdownContent content={content} />).container;
}

test("renders bold text", () => {
  renderMarkdown("the set **L** has r elements");

  expect(screen.getByText("L").tagName).toBe("STRONG");
});

test("renders bullet lists", () => {
  renderMarkdown("- first\n- second");

  expect(screen.getAllByRole("listitem")).toHaveLength(2);
});

test("renders inline parenthesis math inline", () => {
  const container = renderMarkdown(String.raw`the set \(x^2\) is small`);

  expect(container.querySelector(".katex")).not.toBeNull();
  expect(container.querySelector(".katex-display")).toBeNull();
});

test("renders inline math at the start of a line inline", () => {
  const container = renderMarkdown(String.raw`\(L\) is a set`);

  expect(container.querySelector(".katex")).not.toBeNull();
  expect(container.querySelector(".katex-display")).toBeNull();
  expect(container.textContent).toContain("is a set");
});

test("renders bracket math as a display block", () => {
  const container = renderMarkdown(String.raw`so \[x^2\] holds`);

  expect(container.querySelector(".katex-display")).not.toBeNull();
});

test("renders double dollar blocks as display math", () => {
  const container = renderMarkdown("$$\nx^2\n$$");

  expect(container.querySelector(".katex-display")).not.toBeNull();
});

test("leaves single dollar signs as text", () => {
  const container = renderMarkdown("costs $5 and $10");

  expect(container.querySelector(".katex")).toBeNull();
  expect(container.textContent).toBe("costs $5 and $10");
});

test("renders unfinished math without throwing", () => {
  const container = renderMarkdown(String.raw`the set \(\mathbb R^`);

  expect(container.textContent).toContain("the set");
});

test("renders broken math without a thrown error", () => {
  const container = renderMarkdown(String.raw`see \(\frac{1}{\)`);

  expect(container.textContent).toContain("see");
});

test("links each citation where it appears in the text", () => {
  const citations: Citation[] = [makeCitation("S1", 2), makeCitation("S2", 7)];
  const content = "**It is independent [[S1]]** and spans [[S1]][[S2]].\n\n- listed [[S2]]";
  const { container } = render(<MarkdownContent content={content} citations={citations} currentDocumentId="doc-1" />);

  const links = screen.getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual(["p 2", "p 2", "p 7", "p 7"]);
  expect(links[0].closest("strong")).not.toBeNull();
  expect(links[2]).toHaveAttribute("href", "/documents/doc-1?sourcePage=7");
  expect(links[3].closest("li")).not.toBeNull();
  expect(container.textContent).not.toContain("[");
});

test("leaves citation markers inside code alone", () => {
  const container = renderMarkdown("`[[S1]]`");

  expect(container.querySelector("code")?.textContent).toBe("[[S1]]");
});

test("opens web links in a new tab", () => {
  renderMarkdown("[notes](https://example.test/notes)");

  const link = screen.getByRole("link", { name: "notes" });
  expect(link).toHaveAttribute("href", "https://example.test/notes");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(link).toHaveAttribute("title", "https://example.test/notes");
});

test("renders other link schemes as plain text", () => {
  renderMarkdown("[click](javascript:alert(1))");

  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText("click")).toBeInTheDocument();
});

test("never loads images", () => {
  const container = renderMarkdown("![a diagram](https://example.test/a.png)");

  expect(container.querySelector("img")).toBeNull();
  expect(container.textContent).toContain("a diagram");
});

test("shows raw HTML as text", () => {
  const container = renderMarkdown("<b>hi</b>");

  expect(container.querySelector("b")).toBeNull();
  expect(container.textContent).toContain("<b>hi</b>");
});

test("renders tables", () => {
  renderMarkdown("| a | b |\n|---|---|\n| 1 | 2 |");

  expect(screen.getByRole("table")).toBeInTheDocument();
});

test("renders code without rewriting math inside it", () => {
  const container = renderMarkdown("```\n\\(x\\)\n```");

  expect(container.querySelector("pre")).not.toBeNull();
  expect(container.querySelector(".katex")).toBeNull();
  expect(container.textContent).toContain("\\(x\\)");
});
