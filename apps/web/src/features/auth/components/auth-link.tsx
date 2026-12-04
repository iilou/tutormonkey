import Link from "next/link";
import type { ComponentProps } from "react";

export function AuthLink(props: ComponentProps<typeof Link>) {
  return <Link className="text-fg underline-offset-4 transition-colors duration-150 ease-out hover:underline" {...props} />;
}
