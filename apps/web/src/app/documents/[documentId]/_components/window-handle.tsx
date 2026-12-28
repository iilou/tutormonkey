import { type KeyboardEvent, type PointerEvent, type ReactNode, useRef } from "react";

import { cn } from "@/utils/cn";

import type { WindowBox } from "./window-box";

const STEP = 20;
const LARGE_STEP = 80;

const directions: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type WindowHandleProps = {
  label: string;
  box: WindowBox;
  onDrag: (startBox: WindowBox, right: number, down: number) => void;
  className: string;
  children: ReactNode;
};

export function WindowHandle({ label, box, onDrag, className, children }: WindowHandleProps) {
  const drag = useRef<{ x: number; y: number; box: WindowBox } | null>(null);

  function dragWithKeyboard(event: KeyboardEvent) {
    const direction = directions[event.key];
    if (!direction) {
      return;
    }
    event.preventDefault();
    const step = event.shiftKey ? LARGE_STEP : STEP;
    onDrag(box, direction[0] * step, direction[1] * step);
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, box };
  }

  function continueDrag(event: PointerEvent) {
    if (drag.current) {
      onDrag(drag.current.box, event.clientX - drag.current.x, event.clientY - drag.current.y);
    }
  }

  return (
    <button
      type="button"
      aria-label={label}
      title={`${label}: drag, or use the arrow keys`}
      onKeyDown={dragWithKeyboard}
      onPointerDown={startDrag}
      onPointerMove={continueDrag}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      className={cn("touch-none text-fg-muted transition-colors duration-150 ease-out select-none hover:text-fg", className)}
    >
      {children}
    </button>
  );
}
