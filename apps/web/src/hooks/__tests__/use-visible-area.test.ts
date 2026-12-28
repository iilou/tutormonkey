import { renderHook } from "@testing-library/react";

import { useVisibleArea } from "../use-visible-area";

function stubVisualViewport() {
  const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 800, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  return viewport;
}

function readArea() {
  const { style } = document.documentElement;
  return [style.getPropertyValue("--visible-top"), style.getPropertyValue("--visible-height")];
}

afterEach(() => vi.unstubAllGlobals());

test("follows the keyboard opening, the page shifting and the keyboard closing", () => {
  const viewport = stubVisualViewport();
  renderHook(() => useVisibleArea());
  expect(readArea()).toEqual(["0px", "800px"]);

  Object.assign(viewport, { height: 460 });
  viewport.dispatchEvent(new Event("resize"));
  Object.assign(viewport, { offsetTop: 120 });
  viewport.dispatchEvent(new Event("scroll"));
  expect(readArea()).toEqual(["120px", "460px"]);

  Object.assign(viewport, { offsetTop: 0, height: 800 });
  viewport.dispatchEvent(new Event("resize"));
  expect(readArea()).toEqual(["0px", "800px"]);
});

test("leaves the layout alone while the page is pinch-zoomed", () => {
  const viewport = stubVisualViewport();
  renderHook(() => useVisibleArea());

  Object.assign(viewport, { scale: 2, height: 400, offsetTop: 90 });
  viewport.dispatchEvent(new Event("resize"));

  expect(readArea()).toEqual(["", ""]);
});

test("stops following after unmount", () => {
  const viewport = stubVisualViewport();
  const { unmount } = renderHook(() => useVisibleArea());

  unmount();
  viewport.dispatchEvent(new Event("resize"));

  expect(readArea()).toEqual(["", ""]);
});
