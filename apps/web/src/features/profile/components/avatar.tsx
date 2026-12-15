import { UserRound } from "lucide-react";
import Image from "next/image";

import { cn } from "@/utils/cn";

const LARGEST_AVATAR_PIXELS = 128;

export function Avatar({ url, className }: { url: string | null | undefined; className: string }) {
  if (!url) {
    return (
      <span
        data-slot="avatar"
        aria-hidden="true"
        className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-active text-fg-muted", className)}
      >
        <UserRound />
      </span>
    );
  }
  return (
    <Image
      data-slot="avatar"
      src={url}
      alt=""
      width={LARGEST_AVATAR_PIXELS}
      height={LARGEST_AVATAR_PIXELS}
      unoptimized
      className={cn("shrink-0 rounded-full bg-active object-cover", className)}
    />
  );
}
