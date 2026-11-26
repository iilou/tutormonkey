"use client";

import { type KeyboardEvent, type PointerEvent, useRef } from "react";

export function PanelResizeHandle({ width, min, max, onResize, controls }: {
  width: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  controls: string;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);

  function resizeWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 80 : 20;
    const sizes = { ArrowLeft: width + step, ArrowRight: width - step, Home: min, End: max };
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    onResize(sizes[event.key]);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width };
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="Resize document tools"
      aria-orientation="vertical"
      aria-controls={controls}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={`${width} pixels`}
      onKeyDown={resizeWithKeyboard}
      onPointerDown={startDrag}
      onPointerMove={(event) => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
          onResize(drag.current.width + drag.current.x - event.clientX);
        }
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      className="absolute inset-y-0 -left-1.5 z-10 hidden w-3 cursor-col-resize touch-none items-center justify-center select-none focus-visible:outline-2 focus-visible:outline-ring lg:flex"
    >
      <span aria-hidden="true" className="h-9 w-1 rounded-full bg-input" />
    </div>
  );
}
