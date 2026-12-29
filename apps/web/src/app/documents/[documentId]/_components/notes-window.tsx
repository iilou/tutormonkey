import { GripHorizontal } from "lucide-react";
import { type ReactNode, useCallback, useRef, useState } from "react";

import { Surface } from "@/components/ui/surface";
import { cn } from "@/utils/cn";

import { useIsTouched } from "./use-is-touched";
import { type Bounds, fitBox, moveBox, resizeBox, type WindowBox } from "./window-box";
import { WindowHandle } from "./window-handle";

type NotesWindowProps = {
  box: WindowBox;
  onBoxChange: (box: WindowBox) => void;
  isFaded: boolean;
  children: ReactNode;
};

export function NotesWindow({ box, onBoxChange, isFaded, children }: NotesWindowProps) {
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const measure = useCallback((layer: HTMLDivElement | null) => {
    if (!layer) {
      return;
    }
    const readBounds = () => setBounds({ width: layer.clientWidth, height: layer.clientHeight });
    readBounds();
    const observer = new ResizeObserver(readBounds);
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={measure} className="pointer-events-none absolute inset-x-0 top-(--header-height,0px) bottom-0 z-10 overflow-clip">
      {bounds && (
        <FittedWindow box={fitBox(box, bounds)} bounds={bounds} onBoxChange={onBoxChange} isFaded={isFaded}>
          {children}
        </FittedWindow>
      )}
    </div>
  );
}

function FittedWindow({ box, bounds, onBoxChange, isFaded, children }: NotesWindowProps & { bounds: Bounds }) {
  const frame = useRef<HTMLDivElement>(null);
  const isTouched = useIsTouched(frame, isFaded);

  return (
    <Surface
      ref={frame}
      as="section"
      aria-label="Floating notes"
      style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
      className={cn(
        "pointer-events-auto absolute flex flex-col overflow-hidden border-line-strong bg-surface-elevated shadow-floating",
        "transition-opacity duration-150 ease-out",
        isFaded && !isTouched && "opacity-40 hover:opacity-100 has-focus-visible:opacity-100",
      )}
    >
      <WindowHandle
        label="Move notes"
        box={box}
        onDrag={(start, right, down) => onBoxChange(moveBox(start, right, down, bounds))}
        className="flex h-6 shrink-0 cursor-grab items-center justify-center focus-visible:-outline-offset-2 active:cursor-grabbing"
      >
        <GripHorizontal aria-hidden="true" className="size-4" />
      </WindowHandle>
      <div className="min-h-0 flex-1 pb-3">{children}</div>
      <WindowHandle
        label="Resize notes from the left"
        box={box}
        onDrag={(start, right, down) => onBoxChange(resizeBox(start, "left", right, down, bounds))}
        className="absolute bottom-0 left-0 size-5 cursor-nesw-resize"
      >
        <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 size-2 border-b-2 border-l-2 border-current" />
      </WindowHandle>
      <WindowHandle
        label="Resize notes from the right"
        box={box}
        onDrag={(start, right, down) => onBoxChange(resizeBox(start, "right", right, down, bounds))}
        className="absolute right-0 bottom-0 size-5 cursor-nwse-resize"
      >
        <span aria-hidden="true" className="absolute right-1.5 bottom-1.5 size-2 border-r-2 border-b-2 border-current" />
      </WindowHandle>
    </Surface>
  );
}
