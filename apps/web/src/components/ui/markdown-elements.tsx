import type { ComponentProps } from "react";
import type { Components, ExtraProps } from "react-markdown";

const WEB_PROTOCOLS = ["http:", "https:"];

export const markdownElements: Components = {
  strong: ({ children }) => <strong className="font-medium text-fg">{children}</strong>,
  ul: ({ children }) => <ul className={listStyles("list-disc")}>{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className={listStyles("list-decimal")}>
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-1 [&>ol]:mt-1 [&>ul]:mt-1">{children}</li>,
  h1: Heading,
  h2: Heading,
  h3: Heading,
  h4: Heading,
  h5: Heading,
  h6: Heading,
  blockquote: ({ children }) => <blockquote className="border-l border-line pl-3 text-fg-muted">{children}</blockquote>,
  code: ({ children }) => <code className="rounded-chip bg-surface-subtle px-1 font-sans">{children}</code>,
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-chip bg-surface-subtle px-3 py-2 font-sans wrap-normal whitespace-pre [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="border-collapse wrap-normal">{children}</table>
    </div>
  ),
  th: ({ children, style }) => (
    <th style={style} className="border border-line px-2 py-1 text-left font-medium text-fg">
      {children}
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style} className="border border-line px-2 py-1">
      {children}
    </td>
  ),
  hr: () => <hr className="border-line-faint" />,
  a: Link,
  img: ({ alt }) => <span>{alt}</span>,
};

function listStyles(marker: string) {
  return `flex flex-col gap-1 pl-5 ${marker} marker:text-fg-muted`;
}

function Heading({ node, children }: ComponentProps<"h2"> & ExtraProps) {
  let Tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" = "h2";
  if (node) {
    Tag = node.tagName as typeof Tag;
  }
  return <Tag className="font-medium tracking-[-0.01em] text-fg">{children}</Tag>;
}

function Link({ href, children }: ComponentProps<"a">) {
  if (!isWebLink(href)) {
    return <span>{children}</span>;
  }
  return (
    <a
      href={href}
      title={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-fg underline underline-offset-2 transition-colors duration-150 ease-out hover:text-fg-hover"
    >
      {children}
    </a>
  );
}

function isWebLink(href: string | undefined) {
  if (!href) {
    return false;
  }
  try {
    const protocol = new URL(href).protocol;
    return WEB_PROTOCOLS.includes(protocol);
  } catch {
    return false;
  }
}
