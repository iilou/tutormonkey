"use client";

import { type KeyboardEvent, type PointerEvent, useRef } from "react";

import { cn } from "@/utils/cn";

export function PanelResizeHandle({ width, min, max, onResize, controls, label, edge = "left" }: {
  width: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  controls: string;
  label: string;
  edge?: "left" | "right";
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  let growDirection = -1;
  if (edge === "right") {
    growDirection = 1;
  }

  function resizeWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 80 : 20;
    const growStep = growDirection * step;
    const sizes = { ArrowLeft: width - growStep, ArrowRight: width + growStep, Home: min, End: max };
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
      aria-label={label}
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
          onResize(drag.current.width + growDirection * (event.clientX - drag.current.x));
        }
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      className={cn(
        "group absolute inset-y-0 z-10 hidden w-3 cursor-col-resize touch-none justify-center select-none focus-visible:outline-none lg:flex",
        edge === "left" && "-left-1.5",
        edge === "right" && "-right-1.5",
      )}
    >
      <span
        aria-hidden="true"
        className="h-full w-px transition-colors duration-150 ease-out group-hover:bg-fg-muted group-focus-visible:bg-fg"
      />
    </div>
  );
}
