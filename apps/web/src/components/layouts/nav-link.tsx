"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/utils/cn";

export function NavLink({ href, number, children, className }: {
  href: string;
  number?: string;
  children: ReactNode;
  className?: string;
}) {
  const isActive = usePathname() === href;
  let ariaCurrent: "page" | undefined;
  if (isActive) {
    ariaCurrent = "page";
  }

  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={ariaCurrent}
      className={cn(
        "inline-flex h-8 items-center gap-2 text-sm font-medium text-fg-muted",
        "transition-colors duration-150 ease-out hover:text-fg-hover aria-[current=page]:text-fg",
        className,
      )}
    >
      {number && (
        <span aria-hidden="true" className="text-fg-muted tabular-nums">
          {number}
        </span>
      )}
      {children}
    </Link>
  );
}
