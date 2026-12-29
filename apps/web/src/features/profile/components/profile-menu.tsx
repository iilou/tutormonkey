"use client";

import { LogOut, UserRound } from "lucide-react";
import { unstable_rethrow, usePathname, useRouter } from "next/navigation";
import { type ReactNode, useTransition } from "react";

import { buttonStyles } from "@/components/ui/button";
import { MenuDivider } from "@/components/ui/menu-divider";
import { MenuRow } from "@/components/ui/menu-row";
import { useMenu } from "@/components/ui/use-menu";
import { paths } from "@/config/paths";
import { notifyError } from "@/lib/notifications";
import { forgetSavedFiles } from "@/lib/saved-files";
import { cn } from "@/utils/cn";
import { actionErrorMessage } from "@/utils/error-message";

import { useProfile } from "../api/get-profile";
import { Avatar } from "./avatar";
import { ThemeRow } from "./theme-row";

type ProfileMenuProps = {
  signOutAction: () => Promise<void>;
  creditRow?: ReactNode;
};

export function ProfileMenu({ signOutAction, creditRow }: ProfileMenuProps) {
  const router = useRouter();
  const isOnProfile = usePathname() === paths.profile.getHref();
  const [isSigningOut, startSignOut] = useTransition();
  const profileQuery = useProfile();
  const menu = useMenu("end");
  const username = profileQuery.data?.username;

  let currentPage: "page" | undefined;
  if (isOnProfile) {
    currentPage = "page";
  }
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
      await forgetSavedFiles();
      try {
        await signOutAction();
      } catch (error) {
        unstable_rethrow(error);
        notifyError(actionErrorMessage(error));
      }
    });
  }

  const viewProfileItem = { label: "View profile", icon: <UserRound />, onSelect: viewProfile };
  const signOutItem = { label: "Sign out", icon: <LogOut />, onSelect: signOut };

  return (
    <>
      <button
        {...menu.triggerProps}
        aria-label={accessibleName}
        aria-current={currentPage}
        title={label}
        disabled={isSigningOut}
        className={buttonStyles({
          variant: "secondary",
          size: "lg",
          className: cn(
            "min-w-0 justify-start pr-4 pl-1 font-normal max-sm:pr-1",
            isOnProfile && "border-line-strong bg-active text-fg max-sm:border-fg-muted",
          ),
        })}
      >
        <Avatar url={profileQuery.data?.avatar_url} className="size-8" />
        <span className="hidden max-w-32 min-w-0 truncate sm:inline">
          {label}
        </span>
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
