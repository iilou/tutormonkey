"use client";

import { usePathname } from "next/navigation";

import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { ButtonLink } from "@/components/ui/button";
import { paths } from "@/config/paths";

export function SignedOutActions() {
  const pathname = usePathname();
  if (pathname !== paths.home.getHref()) {
    return <ThemeToggle />;
  }
  return (
    <ButtonLink href={paths.signIn.getHref()} prefetch={false} variant="primary" size="sm">
      Sign in
    </ButtonLink>
  );
}
