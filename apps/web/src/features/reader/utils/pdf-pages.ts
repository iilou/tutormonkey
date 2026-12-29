import type { PageSpot } from "./page-spot";

export function pickVisiblePage(ratios: Map<number, number>) {
  let best: number | null = null;
  let bestRatio = 0;
  for (const [page, ratio] of ratios) {
    const isBetter = ratio > bestRatio || (ratio === bestRatio && best !== null && page < best);
    if (ratio > 0 && isBetter) {
      best = page;
      bestRatio = ratio;
    }
  }
  return best;
}

export function pagesToMount(visible: Set<number>, numPages: number, buffer = 2) {
  const pages = new Set<number>();
  for (const page of visible) {
    const first = Math.max(1, page - buffer);
    const last = Math.min(numPages, page + buffer);
    for (let number = first; number <= last; number++) {
      pages.add(number);
    }
  }
  return pages;
}

export function pageOfNode(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  const holder = element?.closest<HTMLElement>("[data-page]");
  if (!holder) {
    return null;
  }
  return Number(holder.dataset.page);
}

export function growthAboveSpot(before: number[], after: number[], { page, offset }: PageSpot) {
  let growth = 0;
  for (let index = 0; index < page - 1; index++) {
    growth += after[index] - before[index];
  }
  return growth + offset * (after[page - 1] - before[page - 1]);
}
