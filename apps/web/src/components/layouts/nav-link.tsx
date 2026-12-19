"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { buttonStyles } from "@/components/ui/button";

type NavLinkProps = {
  href: string;
  icon?: ReactNode;
  children: ReactNode;
};

export function NavLink({ href, icon, children }: NavLinkProps) {
  const pathname = usePathname();
  const isActive = pathname === href || pathname.startsWith(`${href}/`);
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
        size: "md",
        isMono: true,
        className: "justify-start aria-[current=page]:bg-active aria-[current=page]:text-fg aria-[current=page]:[&_svg]:text-accent",
      })}
    >
      {icon}
      {children}
    </Link>
  );
}
