"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { buttonStyles } from "@/components/ui/button";

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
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
        size: "lg",
        className: "aria-[current=page]:bg-active aria-[current=page]:text-fg",
      })}
    >
      {children}
    </Link>
  );
}
