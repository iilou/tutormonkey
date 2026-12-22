"use client";

import { usePathname } from "next/navigation";

import { Tabs } from "@/components/ui/tabs";
import { paths } from "@/config/paths";

const hrefs = {
  library: paths.library.getHref(),
  courses: paths.courses.getHref(),
  profile: paths.profile.getHref(),
};

const mainTabs = [
  { id: "library" as const, label: "Library" },
  { id: "courses" as const, label: "Courses" },
];

const profileTab = { id: "profile" as const, label: "Profile" };

export function MainNav() {
  const pathname = usePathname();
  const isOnProfile = pathname === hrefs.profile;

  return (
    <Tabs variant="nav" label="Main" tabs={isOnProfile ? [...mainTabs, profileTab] : mainTabs} hrefs={hrefs} />
  );
}
