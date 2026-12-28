import { useEffect } from "react";

const TOP = "--visible-top";
const HEIGHT = "--visible-height";
const ZOOMED_IN_FROM = 1.01;
const OPENS_KEYBOARD =
  "textarea, [contenteditable]:not([contenteditable='false']), input:not([type='button'], [type='checkbox'], [type='color'], [type='file'], [type='radio'], [type='range'], [type='reset'], [type='submit'])";

export function useVisibleArea() {
  useEffect(() => {
    const visible = window.visualViewport;
    const root = document.documentElement.style;
    if (!visible) {
      return;
    }

    let frame = 0;

    function clear() {
      root.removeProperty(TOP);
      root.removeProperty(HEIGHT);
    }

    function follow() {
      if (!visible || visible.scale >= ZOOMED_IN_FROM || !document.activeElement?.matches(OPENS_KEYBOARD)) {
        clear();
        return;
      }
      root.setProperty(TOP, `${Math.max(0, visible.offsetTop)}px`);
      root.setProperty(HEIGHT, `${visible.height}px`);
    }

    function followNextFrame() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    }

    follow();
    document.addEventListener("focusin", followNextFrame);
    document.addEventListener("focusout", followNextFrame);
    visible.addEventListener("resize", follow);
    visible.addEventListener("scroll", follow);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", followNextFrame);
      document.removeEventListener("focusout", followNextFrame);
      visible.removeEventListener("resize", follow);
      visible.removeEventListener("scroll", follow);
      clear();
    };
  }, []);
}
