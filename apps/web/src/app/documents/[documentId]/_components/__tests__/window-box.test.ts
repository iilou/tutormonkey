import {
  DEFAULT_WINDOW_BOX,
  fitBox,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  moveBox,
  resizeBox,
  WINDOW_MARGIN,
  type WindowBox,
} from "../window-box";

const bounds = { width: 1000, height: 800 };
const box = { x: 100, y: 100, width: 400, height: 300 };

function expectInside(result: WindowBox, area = bounds) {
  expect(result.x).toBeGreaterThanOrEqual(WINDOW_MARGIN);
  expect(result.y).toBeGreaterThanOrEqual(WINDOW_MARGIN);
  expect(result.x + result.width).toBeLessThanOrEqual(area.width - WINDOW_MARGIN);
  expect(result.y + result.height).toBeLessThanOrEqual(area.height - WINDOW_MARGIN);
}

test("starts in the top right corner", () => {
  expect(fitBox(DEFAULT_WINDOW_BOX, bounds)).toEqual({ x: 632, y: 16, width: 360, height: 440 });
});

test("moves by the dragged distance", () => {
  expect(moveBox(box, 50, -20, bounds)).toEqual({ ...box, x: 150, y: 80 });
});

test.each([
  [9999, 9999],
  [-9999, -9999],
  [9999, -9999],
])("never leaves the reader when moved by %i, %i", (right, down) => {
  const moved = moveBox(box, right, down, bounds);

  expectInside(moved);
  expect([moved.width, moved.height]).toEqual([box.width, box.height]);
});

test("the right corner keeps the left edge in place", () => {
  expect(resizeBox(box, "right", 60, 40, bounds)).toEqual({ x: 100, y: 100, width: 460, height: 340 });
});

test("the left corner keeps the right edge in place", () => {
  expect(resizeBox(box, "left", -60, 40, bounds)).toEqual({ x: 40, y: 100, width: 460, height: 340 });
});

test.each(["left", "right"] as const)("resizing from the %s stops at the smallest size and at the edges", (side) => {
  const inward = side === "left" ? 9999 : -9999;

  const smallest = resizeBox(box, side, inward, -9999, bounds);
  const largest = resizeBox(box, side, -inward, 9999, bounds);

  expect([smallest.width, smallest.height]).toEqual([MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT]);
  expectInside(smallest);
  expectInside(largest);
  expect(largest.width).toBeGreaterThan(box.width);
});

test("moves and shrinks to fit a smaller reader", () => {
  const small = { width: 380, height: 260 };

  const fitted = fitBox({ x: 700, y: 500, width: 400, height: 300 }, small);

  expect(fitted).toEqual({ x: 8, y: 8, width: 364, height: 244 });
  expectInside(fitted, small);
});
