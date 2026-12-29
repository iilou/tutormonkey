import { type RefObject, useEffect, useState } from "react";

export function useIsTouched(target: RefObject<HTMLElement | null>, isWatching: boolean) {
  const [isTouched, setIsTouched] = useState(false);

  useEffect(() => {
    if (!isWatching) {
      return;
    }
    function follow(event: PointerEvent) {
      const isInside = event.target instanceof Node && (target.current?.contains(event.target) ?? false);
      setIsTouched(event.pointerType === "touch" && isInside);
    }
    document.addEventListener("pointerdown", follow, true);
    return () => {
      document.removeEventListener("pointerdown", follow, true);
      setIsTouched(false);
    };
  }, [target, isWatching]);

  return isTouched;
}
