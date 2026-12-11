const CODE_PARTS = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;
const INLINE_MATH = /\\\(([\s\S]+?)\\\)/g;
const DISPLAY_MATH = /\\\[([\s\S]+?)\\\]/g;

export function rewriteMathDelimiters(content: string) {
  const parts = content.split(CODE_PARTS);
  return parts.map(rewritePart).join("");
}

function rewritePart(part: string, index: number) {
  const isCode = index % 2 === 1;
  if (isCode) {
    return part;
  }
  const withDisplayMath = part.replace(DISPLAY_MATH, (_match, body: string) => `\n$$\n${body}\n$$\n`);
  return withDisplayMath.replace(INLINE_MATH, (_match, body: string) => `$$${body}$$`);
}
