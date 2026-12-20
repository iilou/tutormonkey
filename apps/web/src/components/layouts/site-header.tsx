import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { Wordmark } from "@/components/layouts/wordmark";
import { Tabs } from "@/components/ui/tabs";
import { paths } from "@/config/paths";

type HeaderLinkId = "library" | "courses";

const allLinks = [
  { id: "library" as const, label: "Library" },
  { id: "courses" as const, label: "Courses" },
];

const hrefs: Record<HeaderLinkId, string> = {
  library: paths.library.getHref(),
  courses: paths.courses.getHref(),
};

type SiteHeaderProps = {
  actions?: ReactNode;
  links?: HeaderLinkId[];
};

export function SiteHeader({ actions, links = ["library"] }: SiteHeaderProps) {
  let headerActions = actions;
  if (!actions) {
    headerActions = <ThemeToggle />;
  }
  const navTabs = allLinks.filter((link) => links.includes(link.id));

  return (
    <header className="fixed inset-x-0 top-0 z-30 bg-linear-to-b from-canvas from-40% to-transparent">
      <div className="mx-auto grid h-16 max-w-[80rem] grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 sm:px-8 lg:px-12">
        <div className="flex min-w-0 items-center">
          <Wordmark />
        </div>
        <Tabs variant="nav" label="Main" tabs={navTabs} hrefs={hrefs} />
        <div className="flex min-w-0 items-center justify-end gap-2">{headerActions}</div>
      </div>
    </header>
  );
}
