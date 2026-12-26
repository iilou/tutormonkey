import { type RefObject, useEffect, useRef, useState } from "react";

const EDGE_THAT_STILL_COUNTS_AS_HIDDEN = "-48px 0px";

type ReturnTargetOptions = {
  scrollArea: RefObject<HTMLElement | null>;
  messageId: string | null;
  isLoaded: boolean;
  hasOlder: boolean;
  canLoadOlder: boolean;
  loadOlder: () => void;
};

export function useReturnTarget({
  scrollArea,
  messageId,
  isLoaded,
  hasOlder,
  canLoadOlder,
  loadOlder,
}: ReturnTargetOptions) {
  const requestedId = useRef<string | null>(null);
  const [hiddenId, setHiddenId] = useState<string | null>(null);

  useEffect(() => {
    const target = findAddon(scrollArea.current, messageId);
    if (!target || !isLoaded) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const isVisible = entries.at(-1)?.isIntersecting ?? false;
        setHiddenId(isVisible ? null : messageId);
      },
      { root: scrollArea.current, rootMargin: EDGE_THAT_STILL_COUNTS_AS_HIDDEN },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [scrollArea, messageId, isLoaded]);

  useEffect(() => {
    if (requestedId.current === null || requestedId.current !== messageId) {
      return;
    }
    if (isLoaded) {
      requestedId.current = null;
      showAddon(scrollArea.current, messageId);
    } else if (canLoadOlder) {
      loadOlder();
    }
  }, [scrollArea, messageId, isLoaded, canLoadOlder, loadOlder]);

  function goBack() {
    if (isLoaded) {
      showAddon(scrollArea.current, messageId);
      return;
    }
    requestedId.current = messageId;
    if (canLoadOlder) {
      loadOlder();
    }
  }

  const isOutOfView = isLoaded ? hiddenId === messageId : hasOlder;
  return { isAway: messageId !== null && isOutOfView, goBack };
}

function showAddon(scrollArea: HTMLElement | null, messageId: string | null) {
  const addon = findAddon(scrollArea, messageId);
  addon?.scrollIntoView({ block: "start" });
  addon?.focus({ preventScroll: true });
}

function findAddon(scrollArea: HTMLElement | null, messageId: string | null) {
  const addons = scrollArea?.querySelectorAll<HTMLElement>("[data-message-addon]") ?? [];
  return Array.from(addons).find((addon) => addon.dataset.messageAddon === messageId);
}
