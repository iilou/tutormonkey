import "katex/dist/katex.min.css";

import { memo, type ReactNode, useMemo } from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import type { Citation } from "@/types/api";
import { remarkCitations } from "@/utils/citations";
import { cn } from "@/utils/cn";
import { rewriteMathDelimiters } from "@/utils/math-delimiters";

import { CitationLink } from "./citation-link";
import { markdownElements } from "./markdown-elements";

const remarkPlugins: Options["remarkPlugins"] = [
  remarkGfm,
  [remarkMath, { singleDollarTextMath: false }],
  remarkCitations,
];
const rehypePlugins: Options["rehypePlugins"] = [[rehypeKatex, { throwOnError: false, errorColor: "inherit" }]];

type MarkdownContentProps = {
  content: string;
  citations?: Citation[];
  currentDocumentId?: string;
  conversationId?: string;
};

export const MarkdownContent = memo(function MarkdownContent({
  content,
  citations,
  currentDocumentId,
  conversationId,
}: MarkdownContentProps) {
  const elements = useMemo<Components>(() => {
    function InlineCitation({ children }: { children?: ReactNode }) {
      const sourceId = String(children);
      const citation = citations?.find((candidate) => candidate.source_id === sourceId);
      return (
        <CitationLink
          sourceId={sourceId}
          citation={citation}
          currentDocumentId={currentDocumentId}
          conversationId={conversationId}
        />
      );
    }
    return { ...markdownElements, cite: InlineCitation };
  }, [citations, currentDocumentId, conversationId]);

  return (
    <div
      className={cn(
        "flex max-w-[65ch] min-w-0 flex-col gap-3 leading-relaxed wrap-anywhere text-fg-secondary",
        "[&_.katex-display]:my-0 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden",
      )}
    >
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={elements}>
        {rewriteMathDelimiters(content)}
      </ReactMarkdown>
    </div>
  );
});
