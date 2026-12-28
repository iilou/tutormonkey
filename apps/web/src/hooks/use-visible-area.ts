import { useEffect } from "react";

const TOP = "--visible-top";
const HEIGHT = "--visible-height";
const ZOOMED_IN_FROM = 1.01;

export function useVisibleArea() {
  useEffect(() => {
    const visible = window.visualViewport;
    const root = document.documentElement.style;
    if (!visible) {
      return;
    }

    function clear() {
      root.removeProperty(TOP);
      root.removeProperty(HEIGHT);
    }

    function follow() {
      if (!visible || visible.scale >= ZOOMED_IN_FROM) {
        clear();
        return;
      }
      root.setProperty(TOP, `${Math.max(0, visible.offsetTop)}px`);
      root.setProperty(HEIGHT, `${visible.height}px`);
    }

    follow();
    visible.addEventListener("resize", follow);
    visible.addEventListener("scroll", follow);
    return () => {
      visible.removeEventListener("resize", follow);
      visible.removeEventListener("scroll", follow);
      clear();
    };
  }, []);
}
