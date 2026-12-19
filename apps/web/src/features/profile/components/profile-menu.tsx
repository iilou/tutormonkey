"use client";

import { ChevronsUpDown, LogOut, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useTransition } from "react";

import { buttonStyles } from "@/components/ui/button";
import { MenuRow } from "@/components/ui/menu-row";
import { useMenu } from "@/components/ui/use-menu";
import { paths } from "@/config/paths";
import { cn } from "@/utils/cn";

import { useProfile } from "../api/get-profile";
import { Avatar } from "./avatar";
import { ThemeRow } from "./theme-row";

type ProfileMenuProps = {
  signOutAction: () => Promise<void>;
  creditRow?: ReactNode;
  isWide?: boolean;
};

export function ProfileMenu({ signOutAction, creditRow, isWide = false }: ProfileMenuProps) {
  const router = useRouter();
  const [isSigningOut, startSignOut] = useTransition();
  const profileQuery = useProfile();
  const menu = useMenu("end");
  const username = profileQuery.data?.username;

  let label = "Profile";
  let accessibleName = "Profile";
  if (username) {
    label = username;
    accessibleName = `Profile, ${username}`;
  }

  function viewProfile() {
    menu.closeAndRefocus();
    router.push(paths.profile.getHref());
  }

  function signOut() {
    menu.closeAndRefocus();
    startSignOut(async () => {
      await signOutAction();
    });
  }

  const viewProfileItem = { label: "View profile", icon: <UserRound />, onSelect: viewProfile };
  const signOutItem = { label: "Sign out", icon: <LogOut />, onSelect: signOut };

  return (
    <>
      <button
        {...menu.triggerProps}
        aria-label={accessibleName}
        title={label}
        disabled={isSigningOut}
        className={buttonStyles({
          variant: "tray",
          size: "lg",
          isMono: true,
          className: cn("min-w-0 justify-start pr-4 pl-1 max-sm:pr-1", isWide && "lg:w-full"),
        })}
      >
        <Avatar url={profileQuery.data?.avatar_url} className="size-8" />
        <span className="hidden max-w-32 min-w-0 truncate sm:inline">
          {label}
        </span>
        {isWide && <ChevronsUpDown aria-hidden="true" className="ml-auto hidden text-fg-muted lg:block" />}
      </button>
      <div {...menu.menuProps}>
        {menu.isOpen && (
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2">
            <MenuRow item={viewProfileItem} hasIcons onSelect={viewProfile} />
            <MenuDivider />
            {creditRow}
            <ThemeRow />
            <MenuDivider />
            <MenuRow item={signOutItem} hasIcons onSelect={signOut} />
          </div>
        )}
      </div>
    </>
  );
}

function MenuDivider() {
  return <div role="separator" className="col-span-full my-1 border-t border-line-faint" />;
}
