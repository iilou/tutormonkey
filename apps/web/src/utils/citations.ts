const CITATION_MARKER = /\[\[(S\d+)\]\]/;

type MarkdownNode = {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  data?: { hName: string };
};

export function remarkCitations() {
  return markCitations;
}

function markCitations(node: MarkdownNode) {
  if (!node.children) {
    return;
  }
  node.children.forEach(markCitations);
  node.children = node.children.flatMap(splitCitations);
}

function splitCitations(node: MarkdownNode): MarkdownNode[] {
  if (node.type !== "text" || !node.value) {
    return [node];
  }
  const parts = node.value.split(CITATION_MARKER);
  return parts.map(toNode).filter((part) => part.value !== "");
}

function toNode(part: string, index: number): MarkdownNode {
  const isSourceId = index % 2 === 1;
  if (isSourceId) {
    return { type: "citation", data: { hName: "cite" }, children: [{ type: "text", value: part }] };
  }
  return { type: "text", value: part };
}
