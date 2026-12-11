import "katex/dist/katex.min.css";

import ReactMarkdown, { type Options } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import { showCitationMarkers } from "@/utils/citations";
import { cn } from "@/utils/cn";
import { rewriteMathDelimiters } from "@/utils/math-delimiters";

import { markdownElements } from "./markdown-elements";

const remarkPlugins: Options["remarkPlugins"] = [remarkGfm, [remarkMath, { singleDollarTextMath: false }]];
const rehypePlugins: Options["rehypePlugins"] = [[rehypeKatex, { throwOnError: false, errorColor: "inherit" }]];

export function MarkdownContent({ content }: { content: string }) {
  const markdown = rewriteMathDelimiters(showCitationMarkers(content));

  return (
    <div
      className={cn(
        "flex max-w-[65ch] min-w-0 flex-col gap-3 text-sm leading-relaxed wrap-anywhere text-fg-secondary",
        "[&_.katex-display]:my-0 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden",
      )}
    >
      <ReactMarkdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={markdownElements}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
