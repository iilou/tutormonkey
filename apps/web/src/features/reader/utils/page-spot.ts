export type PageSpot = { page: number; offset: number };

export const PAGE_GAP = 24;

export function measureOffset(viewport: HTMLElement, page: Element) {
  const { top, height } = page.getBoundingClientRect();
  if (height === 0) {
    return 0;
  }
  return (readingLine(viewport) - top) / height;
}

export function scrollToOffset(viewport: HTMLElement, page: Element, offset: number) {
  const { top, height } = page.getBoundingClientRect();
  viewport.scrollTop += top + offset * height - readingLine(viewport);
}

function readingLine(viewport: HTMLElement) {
  const coveredHeight = parseFloat(getComputedStyle(viewport).scrollPaddingTop) || 0;
  return viewport.getBoundingClientRect().top + coveredHeight + PAGE_GAP;
}
