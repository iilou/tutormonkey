import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type PendingLeave = { go: () => void };

type HistoryNavigation = Event & { navigationType: string; destination: { key: string } };

type NavigationApi = EventTarget & { traverseTo: (key: string) => void };

export function useLeaveGuard(isUnsaved: boolean) {
  const router = useRouter();
  const hasUnsaved = useRef(isUnsaved);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);

  useEffect(() => {
    hasUnsaved.current = isUnsaved;
  }, [isUnsaved]);

  useEffect(() => {
    const navigation = (window as { navigation?: NavigationApi }).navigation;

    function warnBeforeUnload(event: BeforeUnloadEvent) {
      if (hasUnsaved.current) {
        event.preventDefault();
      }
    }

    function holdLink(event: MouseEvent) {
      const href = findInternalHref(event);
      if (!hasUnsaved.current || href === null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPendingLeave({ go: () => router.push(href) });
    }

    function holdHistory(event: Event) {
      const { navigationType, destination, cancelable } = event as HistoryNavigation;
      if (!hasUnsaved.current || navigationType !== "traverse" || !cancelable) {
        return;
      }
      event.preventDefault();
      setPendingLeave({ go: () => navigation?.traverseTo(destination.key) });
    }

    window.addEventListener("beforeunload", warnBeforeUnload);
    document.addEventListener("click", holdLink, true);
    navigation?.addEventListener("navigate", holdHistory);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      document.removeEventListener("click", holdLink, true);
      navigation?.removeEventListener("navigate", holdHistory);
    };
  }, [router]);

  function leaveOrAsk(go: () => void) {
    if (hasUnsaved.current) {
      setPendingLeave({ go });
      return;
    }
    go();
  }

  function leave() {
    hasUnsaved.current = false;
    setPendingLeave(null);
    pendingLeave?.go();
  }

  return { isAsking: pendingLeave !== null, leaveOrAsk, leave, stay: () => setPendingLeave(null) };
}

function findInternalHref(event: MouseEvent): string | null {
  const isPlainClick = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  if (!isPlainClick || !(event.target instanceof Element)) {
    return null;
  }
  const link = event.target.closest("a");
  if (!link || link.target === "_blank" || link.origin !== window.location.origin) {
    return null;
  }
  const opensInPlace = link.pathname === window.location.pathname && link.closest("[data-pages-open-in-place]") !== null;
  if (opensInPlace) {
    return null;
  }
  const href = link.pathname + link.search;
  const isAlreadyHere = href === window.location.pathname + window.location.search;
  if (isAlreadyHere) {
    return null;
  }
  return href + link.hash;
}
