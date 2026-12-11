import { rewriteMathDelimiters } from "../math-delimiters";

test("rewrites inline parenthesis math to double dollars", () => {
  expect(rewriteMathDelimiters(String.raw`the set \(L\) has \(r\) elements`)).toBe(
    "the set $$L$$ has $$r$$ elements",
  );
});

test("rewrites bracket math to a display block", () => {
  expect(rewriteMathDelimiters(String.raw`so \[x^2\] holds`)).toBe("so \n$$\nx^2\n$$\n holds");
});

test("keeps line breaks inside display math", () => {
  const content = String.raw`\[
a + b
\]`;
  expect(rewriteMathDelimiters(content)).toBe("\n$$\n\na + b\n\n$$\n");
});

test("leaves inline code alone", () => {
  const content = String.raw`write \(x\) as ` + "`\\(x\\)`";
  expect(rewriteMathDelimiters(content)).toBe("write $$x$$ as `\\(x\\)`");
});

test("leaves fenced code blocks alone", () => {
  const content = "```\n\\(x\\)\n```\nthen \\(y\\)";
  expect(rewriteMathDelimiters(content)).toBe("```\n\\(x\\)\n```\nthen $$y$$");
});

test("leaves unclosed math alone while it streams", () => {
  expect(rewriteMathDelimiters(String.raw`the set \(\mathbb R^`)).toBe(String.raw`the set \(\mathbb R^`);
});

test("leaves single dollar signs alone", () => {
  expect(rewriteMathDelimiters("costs $5 and $10")).toBe("costs $5 and $10");
});
