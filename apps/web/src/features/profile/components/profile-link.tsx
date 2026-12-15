"use client";

import { ButtonLink } from "@/components/ui/button";
import { paths } from "@/config/paths";
import { cn } from "@/utils/cn";

import { useProfile } from "../api/get-profile";
import { Avatar } from "./avatar";

export function ProfileLink({ className }: { className?: string }) {
  const profileQuery = useProfile();
  const username = profileQuery.data?.username;

  let label = "Profile";
  let accessibleName = "Profile";
  if (username) {
    label = username;
    accessibleName = `Profile, ${username}`;
  }

  return (
    <ButtonLink
      href={paths.profile.getHref()}
      prefetch={false}
      variant="ghost"
      size="sm"
      aria-label={accessibleName}
      title={label}
      className={cn("w-7 min-w-0 shrink px-0 sm:w-auto sm:pr-3 sm:pl-1", className)}
    >
      <Avatar url={profileQuery.data?.avatar_url} className="size-7 sm:size-5" />
      <span data-slot="profile-label" className="hidden max-w-32 truncate sm:inline">
        {label}
      </span>
    </ButtonLink>
  );
}
