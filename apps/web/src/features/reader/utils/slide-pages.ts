const SLIDE_ITEM_SELECTOR = "[data-slide-index]";
const NOTES_SELECTOR = "[data-slide-notes]";

export function slideOfNode(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  const item = element?.closest<HTMLElement>(SLIDE_ITEM_SELECTOR);
  if (!item) {
    return null;
  }
  const index = Number(item.dataset.slideIndex);
  if (!Number.isInteger(index) || index < 0) {
    return null;
  }
  return index + 1;
}

export function findSlide(container: HTMLElement, slide: number) {
  return container.querySelector(`[data-slide-index="${slide - 1}"]`);
}

export function attachNotes(item: HTMLElement, notes: string, isShown: boolean) {
  item.querySelector(NOTES_SELECTOR)?.remove();
  if (!notes) {
    return;
  }

  const block = document.createElement("section");
  block.dataset.slideNotes = "true";
  block.hidden = !isShown;
  block.className = "document-page mt-3 w-0 min-w-full bg-document px-4 py-3 text-sm text-document-fg";

  const label = document.createElement("p");
  label.className = "mb-1 text-2xs font-medium tracking-[0.04em] text-document-fg/60 uppercase";
  label.textContent = "Speaker notes";

  const text = document.createElement("p");
  text.className = "whitespace-pre-line";
  text.textContent = notes;

  block.append(label, text);
  item.append(block);
}

export function showAllNotes(container: HTMLElement, isShown: boolean) {
  for (const block of container.querySelectorAll<HTMLElement>(NOTES_SELECTOR)) {
    block.hidden = !isShown;
  }
}

export function slideExcerpt(texts: string[], notes: string, limit: number) {
  let excerpt = texts.join("\n");
  if (notes) {
    excerpt = `${excerpt}\n\nNotes:\n${notes}`;
  }
  return excerpt.trim().slice(0, limit).trim();
}

export function isSlideInRange(slide: number, slideCount: number) {
  return Number.isInteger(slide) && slide >= 1 && slide <= slideCount;
}
