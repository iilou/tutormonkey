"use client";

import { type CSSProperties, type ReactNode, useRef } from "react";

import { cn } from "@/utils/cn";

import { useHeaderHiding } from "../hooks/use-header-hiding";

const HEADER_HEIGHT = "3.5rem";

export function ReadingFrame({ header, children }: { header: ReactNode; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const isHeaderHidden = useHeaderHiding(frame);
  const headerSpace = {
    "--header-height": HEADER_HEIGHT,
    "--header-shown": isHeaderHidden ? "0px" : HEADER_HEIGHT,
  } as CSSProperties;

  return (
    <div ref={frame} style={headerSpace} className="fills-visible-area flex flex-col overflow-clip">
      <div
        className={cn(
          "absolute inset-x-0 top-0 z-30 transition-transform duration-300 ease-out-soft",
          isHeaderHidden && "-translate-y-full",
        )}
      >
        {header}
      </div>
      {children}
    </div>
  );
}
