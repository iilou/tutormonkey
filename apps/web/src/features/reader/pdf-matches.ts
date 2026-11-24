export function normalizeQuery(query: string) {
  return query.trim().replace(/\s+/g, " ");
}

export function findPdfMatches(text: string, query: string) {
  const escaped = normalizeQuery(query).replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  return text.matchAll(new RegExp(escaped.replaceAll(" ", "\\s+"), "giu"));
}

export function highlightPdfPage(layer: Element, query: string) {
  const runs: { node: Node; start: number; end: number }[] = [];
  let text = "";
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node instanceof HTMLBRElement) {
      text += "\n";
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent) {
      const start = text.length;
      text += node.textContent;
      runs.push({ node, start, end: text.length });
    }
  }

  const highlight = new Highlight();
  let runIndex = 0;
  for (const match of findPdfMatches(text, query)) {
    const end = match.index + match[0].length;
    while (runs[runIndex]?.end <= match.index) runIndex++;
    const first = runs[runIndex];
    while (runs[runIndex]?.end < end) runIndex++;
    const last = runs[runIndex];
    if (first && last) {
      const range = new Range();
      range.setStart(first.node, match.index - first.start);
      range.setEnd(last.node, end - last.start);
      highlight.add(range);
    }
  }
  return highlight;
}
