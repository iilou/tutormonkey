const TYPING_TARGETS = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role=menu]";

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return target.closest(TYPING_TARGETS) !== null;
}

export function plainKey(event: KeyboardEvent): string | null {
  const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
  if (hasModifier || event.isComposing || isTypingTarget(event.target)) {
    return null;
  }
  return event.key.toLowerCase();
}
