import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

import type { Message } from "@/types/api";
import { rewriteMathDelimiters } from "@/utils/math-delimiters";

import { citePages } from "./cited-text";

export function copyReply(message: Message, openDocumentId: string) {
  const { content, citations } = message;
  const text = citePages({ content, citations, openDocumentId, isMarkdown: false });
  const markdown = citePages({ content, citations, openDocumentId, isMarkdown: true });
  const item = new ClipboardItem({
    "text/plain": new Blob([text], { type: "text/plain" }),
    "text/html": new Blob([toHtml(markdown)], { type: "text/html" }),
  });
  return navigator.clipboard.write([item]);
}

export function toHtml(markdown: string) {
  const container = document.createElement("div");
  const root = createRoot(container);
  flushSync(() =>
    root.render(
      <ReactMarkdown remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}>
        {rewriteMathDelimiters(markdown)}
      </ReactMarkdown>,
    ),
  );
  const html = container.innerHTML;
  root.unmount();
  return html;
}
