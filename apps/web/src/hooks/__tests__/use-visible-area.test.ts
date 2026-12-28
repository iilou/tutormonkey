import { renderHook } from "@testing-library/react";

import { useVisibleArea } from "../use-visible-area";

function stubVisualViewport() {
  const viewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 800, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  return viewport;
}

function focusField(tag: "textarea" | "input", type?: string) {
  const field = document.createElement(tag);
  if (type) {
    field.setAttribute("type", type);
  }
  document.body.append(field);
  field.focus();
  return field;
}

function readArea() {
  const { style } = document.documentElement;
  return [style.getPropertyValue("--visible-top"), style.getPropertyValue("--visible-height")];
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
    run(0);
    return 0;
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

test("follows the keyboard opening, the page shifting and the keyboard closing", () => {
  const viewport = stubVisualViewport();
  renderHook(() => useVisibleArea());
  focusField("textarea");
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

test("goes back to the full height when the field loses focus, even if the browser still reports the keyboard", () => {
  const viewport = stubVisualViewport();
  renderHook(() => useVisibleArea());
  const field = focusField("textarea");
  Object.assign(viewport, { height: 460, offsetTop: 24 });
  viewport.dispatchEvent(new Event("resize"));
  expect(readArea()).toEqual(["24px", "460px"]);

  field.blur();
  expect(readArea()).toEqual(["", ""]);
});

test("leaves the height to the browser when its toolbar hides and nothing is being typed", () => {
  const viewport = stubVisualViewport();
  renderHook(() => useVisibleArea());
  focusField("input", "checkbox");

  Object.assign(viewport, { height: 700 });
  viewport.dispatchEvent(new Event("resize"));

  expect(readArea()).toEqual(["", ""]);
});

test("leaves the layout alone while the page is pinch-zoomed", () => {
  const viewport = stubVisualViewport();
  renderHook(() => useVisibleArea());
  focusField("textarea");

  Object.assign(viewport, { scale: 2, height: 400, offsetTop: 90 });
  viewport.dispatchEvent(new Event("resize"));

  expect(readArea()).toEqual(["", ""]);
});

test("stops following after unmount", () => {
  const viewport = stubVisualViewport();
  const { unmount } = renderHook(() => useVisibleArea());
  focusField("textarea");

  unmount();
  viewport.dispatchEvent(new Event("resize"));

  expect(readArea()).toEqual(["", ""]);
});
