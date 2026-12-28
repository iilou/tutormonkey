export type WindowBox = { x: number; y: number; width: number; height: number };

export type Bounds = { width: number; height: number };

export type ResizeSide = "left" | "right";

export const MIN_WINDOW_WIDTH = 300;
export const MIN_WINDOW_HEIGHT = 220;
export const WINDOW_MARGIN = 8;

export const DEFAULT_WINDOW_BOX: WindowBox = { x: Number.MAX_SAFE_INTEGER, y: 16, width: 360, height: 440 };

export function fitBox(box: WindowBox, bounds: Bounds): WindowBox {
  const width = clamp(box.width, MIN_WINDOW_WIDTH, bounds.width - 2 * WINDOW_MARGIN);
  const height = clamp(box.height, MIN_WINDOW_HEIGHT, bounds.height - 2 * WINDOW_MARGIN);
  return {
    x: clamp(box.x, WINDOW_MARGIN, bounds.width - WINDOW_MARGIN - width),
    y: clamp(box.y, WINDOW_MARGIN, bounds.height - WINDOW_MARGIN - height),
    width,
    height,
  };
}

export function moveBox(box: WindowBox, right: number, down: number, bounds: Bounds): WindowBox {
  return fitBox({ ...box, x: box.x + right, y: box.y + down }, bounds);
}

export function resizeBox(box: WindowBox, side: ResizeSide, right: number, down: number, bounds: Bounds): WindowBox {
  const height = clamp(box.height + down, MIN_WINDOW_HEIGHT, bounds.height - WINDOW_MARGIN - box.y);
  if (side === "right") {
    const width = clamp(box.width + right, MIN_WINDOW_WIDTH, bounds.width - WINDOW_MARGIN - box.x);
    return fitBox({ ...box, width, height }, bounds);
  }
  const rightEdge = box.x + box.width;
  const width = clamp(box.width - right, MIN_WINDOW_WIDTH, rightEdge - WINDOW_MARGIN);
  return fitBox({ ...box, x: rightEdge - width, width, height }, bounds);
}

function clamp(value: number, min: number, max: number) {
  return Math.round(Math.max(0, Math.min(Math.max(value, min), max)));
}
