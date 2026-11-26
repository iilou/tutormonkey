"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function NavLink({ href, children, className }: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const active = usePathname() === href;

  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? "page" : undefined}
      className={cn("button hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground", className)}
    >
      {children}
    </Link>
  );
}
