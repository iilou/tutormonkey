"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";

import { TabSlot, TabThumb } from "@/components/ui/tab-thumb";
import { useSlidingThumb } from "@/components/ui/use-sliding-thumb";
import { cn } from "@/utils/cn";

export type TabItem<Id extends string> = {
  id: Id;
  label: string;
  badge?: ReactNode;
  icon?: ReactNode;
  isSplit?: boolean;
};

export type TabsVariant = "underline" | "segmented" | "nav" | "tile";

type TabsLayout = {
  orientation?: "horizontal" | "vertical";
  variant?: TabsVariant;
  isCompact?: boolean;
};

type BaseTabsProps<Id extends string> = TabsLayout & {
  label: string;
  tabs: TabItem<Id>[];
  className?: string;
};

type PanelTabsProps<Id extends string> = BaseTabsProps<Id> & {
  idPrefix: string;
  activeTab: Id;
  onChange: (tab: Id) => void;
};

type LinkTabsProps<Id extends string> = BaseTabsProps<Id> & {
  hrefs: Record<Id, string>;
};

export function Tabs<Id extends string>(props: PanelTabsProps<Id> | LinkTabsProps<Id>) {
  if ("hrefs" in props) {
    return <LinkTabs {...props} />;
  }
  return <PanelTabs {...props} />;
}

function PanelTabs<Id extends string>({ label, idPrefix, tabs, activeTab, onChange, className, ...layout }: PanelTabsProps<Id>) {
  const { listRef, thumb } = useSlidingThumb<HTMLDivElement>(activeTab);

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      aria-orientation={layout.orientation}
      className={listStyles(layout, className)}
    >
      <TabThumb variant={layout.variant} box={thumb} />
      {tabs.map((tab, index) => (
        <TabSlot key={tab.id} tab={tab} variant={layout.variant}>
          <button
            type="button"
            role="tab"
            id={tabId(idPrefix, tab.id)}
            aria-controls={panelId(idPrefix, tab.id)}
            aria-selected={tab.id === activeTab}
            onClick={() => onChange(tab.id)}
            className={tabStyles(layout)}
          >
            <TabContent tab={tab} index={index} variant={layout.variant} />
          </button>
        </TabSlot>
      ))}
    </div>
  );
}

function LinkTabs<Id extends string>({ label, tabs, hrefs, className, ...layout }: LinkTabsProps<Id>) {
  const pathname = usePathname();
  const currentTab = tabs.find((tab) => isCurrentPath(pathname, hrefs[tab.id], layout.variant));
  const { listRef, thumb } = useSlidingThumb<HTMLElement>(currentTab?.id);

  return (
    <nav ref={listRef} aria-label={label} className={listStyles(layout, className)}>
      <TabThumb variant={layout.variant} box={thumb} />
      {tabs.map((tab, index) => {
        let ariaCurrent: "page" | undefined;
        if (tab === currentTab) {
          ariaCurrent = "page";
        }
        return (
          <TabSlot key={tab.id} tab={tab} variant={layout.variant}>
            <Link href={hrefs[tab.id]} prefetch={false} aria-current={ariaCurrent} className={tabStyles(layout)}>
              <TabContent tab={tab} index={index} variant={layout.variant} />
            </Link>
          </TabSlot>
        );
      })}
    </nav>
  );
}

function isCurrentPath(pathname: string, href: string, variant: TabsVariant | undefined) {
  if (variant === "nav") {
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  return pathname === href;
}

function listStyles({ orientation = "horizontal", variant = "underline" }: TabsLayout, className: string | undefined) {
  const isVertical = orientation === "vertical";
  if (variant === "segmented") {
    return cn("relative inline-flex max-w-full items-center rounded-control hairline border-line bg-surface p-[3px]", className);
  }
  if (variant === "nav") {
    return cn("relative inline-flex items-center rounded-full hairline border-line bg-surface p-[3px] backdrop-blur-md", className);
  }
  if (variant === "tile") {
    return cn("grid auto-cols-fr grid-flow-col gap-2", className);
  }
  return cn("flex w-full", isVertical && "flex-col", className);
}

function tabStyles({ orientation = "horizontal", variant = "underline", isCompact = false }: TabsLayout) {
  if (variant === "tile") {
    return cn(
      "relative flex h-21 min-w-0 flex-col-reverse items-start justify-between overflow-hidden rounded-tray p-3 text-xs font-semibold",
      "bg-surface text-fg-secondary hairline border-line inset-shadow-lit transition-colors duration-150 ease-out hover:bg-hover hover:text-fg",
      "aria-selected:border-line-strong aria-selected:bg-active aria-selected:text-fg",
      "[&_svg]:absolute [&_svg]:top-1.5 [&_svg]:right-2 [&_svg]:size-12 [&_svg]:stroke-[1.3] [&_svg]:opacity-40 aria-selected:[&_svg]:opacity-70",
    );
  }
  if (variant !== "underline") {
    return cn(
      "relative flex min-w-0 items-center gap-1.5 text-fg-secondary [&_svg]:shrink-0",
      "transition-colors duration-200 ease-out hover:text-fg aria-selected:text-fg aria-[current=page]:text-fg",
      isCompact && "h-[27px] rounded-tab px-2.5 text-xs [&_svg]:size-3.5",
      variant === "segmented" && !isCompact && "h-[37px] rounded-tab px-3 text-md sm:px-3.5 [&_svg]:size-4",
      variant === "nav" && "h-8 rounded-full px-3.5 text-sm sm:h-[37px] sm:px-4 sm:text-md",
    );
  }
  const isHorizontal = orientation === "horizontal";
  return cn(
    "group flex h-11 min-w-0 items-center gap-2 border-b border-line text-left text-base font-medium",
    "transition-colors duration-150 ease-out focus-visible:-outline-offset-2",
    "aria-selected:border-fg aria-[current=page]:border-fg",
    isHorizontal && "flex-1",
  );
}

type TabContentProps<Id extends string> = {
  tab: TabItem<Id>;
  index: number;
  variant?: TabsVariant;
};

function TabContent<Id extends string>({ tab, index, variant = "underline" }: TabContentProps<Id>) {
  if (variant !== "underline") {
    return (
      <>
        {tab.icon}
        <span className="relative max-w-full truncate">{tab.label}</span>
        {tab.badge !== undefined && <span className="relative text-2xs font-normal text-fg-muted tabular-nums">{tab.badge}</span>}
      </>
    );
  }
  const number = String(index + 1).padStart(2, "0");
  return (
    <>
      <span aria-hidden="true" className="text-fg-muted tabular-nums">
        {number}
      </span>
      <span className="truncate text-fg-secondary group-hover:text-fg group-aria-selected:text-fg group-aria-[current=page]:text-fg">
        {tab.label}
      </span>
      {tab.badge !== undefined && <span className="text-xs text-fg-muted tabular-nums">{tab.badge}</span>}
    </>
  );
}

type TabPanelProps = ComponentProps<"div"> & {
  idPrefix: string;
  tab: string;
  activeTab: string;
};

export function TabPanel({ idPrefix, tab, activeTab, ...props }: TabPanelProps) {
  return (
    <div
      role="tabpanel"
      id={panelId(idPrefix, tab)}
      aria-labelledby={tabId(idPrefix, tab)}
      hidden={tab !== activeTab}
      {...props}
    />
  );
}

function tabId(idPrefix: string, tab: string) {
  return `${idPrefix}-tab-${tab}`;
}

function panelId(idPrefix: string, tab: string) {
  return `${idPrefix}-panel-${tab}`;
}
