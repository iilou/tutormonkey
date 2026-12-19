"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/utils/cn";

export type TabItem<Id extends string> = {
  id: Id;
  label: string;
  badge?: ReactNode;
};

type TabsVariant = "underline" | "pill";

type TabsLayout = {
  orientation?: "horizontal" | "vertical";
  variant?: TabsVariant;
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
  return (
    <div role="tablist" aria-label={label} aria-orientation={layout.orientation} className={listStyles(layout, className)}>
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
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
      ))}
    </div>
  );
}

function LinkTabs<Id extends string>({ label, tabs, hrefs, className, ...layout }: LinkTabsProps<Id>) {
  const pathname = usePathname();

  return (
    <nav aria-label={label} className={listStyles(layout, className)}>
      {tabs.map((tab, index) => {
        const href = hrefs[tab.id];
        let ariaCurrent: "page" | undefined;
        if (pathname === href) {
          ariaCurrent = "page";
        }
        return (
          <Link key={tab.id} href={href} prefetch={false} aria-current={ariaCurrent} className={tabStyles(layout)}>
            <TabContent tab={tab} index={index} variant={layout.variant} />
          </Link>
        );
      })}
    </nav>
  );
}

function listStyles({ orientation = "horizontal", variant = "underline" }: TabsLayout, className: string | undefined) {
  const isVertical = orientation === "vertical";
  if (variant === "pill") {
    return cn("flex gap-1", isVertical && "flex-col", className);
  }
  return cn("flex w-full", isVertical && "flex-col", className);
}

function tabStyles({ orientation = "horizontal", variant = "underline" }: TabsLayout) {
  if (variant === "pill") {
    return cn(
      "flex h-8 min-w-0 items-center rounded-full px-3 font-mono text-sm text-fg-muted",
      "transition-colors duration-150 ease-out hover:text-fg",
      "aria-selected:bg-active aria-selected:text-fg aria-[current=page]:bg-active aria-[current=page]:text-fg",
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
  if (variant === "pill") {
    return (
      <>
        <span className="truncate">{tab.label}</span>
        {tab.badge !== undefined && <span className="ml-1.5 text-xs text-fg-muted tabular-nums">{tab.badge}</span>}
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
