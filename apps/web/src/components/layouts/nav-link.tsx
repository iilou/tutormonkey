"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { buttonStyles } from "@/components/ui/button";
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
      className={buttonStyles({
        variant: "ghost",
        className: cn("justify-start aria-[current=page]:bg-hover aria-[current=page]:text-fg", className),
      })}
    >
      {number && (
        <span aria-hidden="true" className="font-mono text-fg-muted tabular-nums">
          {number}
        </span>
      )}
      {children}
    </Link>
  );
}
