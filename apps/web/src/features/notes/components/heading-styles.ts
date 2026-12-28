const headings = [
  { tag: "h3", style: "text-2xl text-fg" },
  { tag: "h4", style: "text-xl text-fg" },
  { tag: "h5", style: "text-base text-fg" },
  { tag: "h6", style: "text-md text-fg-secondary" },
] as const;

const gaps = ["pt-7", "pt-5", "pt-3", "pt-2"];

export function headingFor(level: number) {
  return headings[level - 1] ?? headings[headings.length - 1];
}

export function gapAbove(level: number) {
  return gaps[level - 1] ?? gaps[gaps.length - 1];
}
