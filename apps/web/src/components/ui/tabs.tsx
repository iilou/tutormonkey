"use client";

import type { ComponentProps, KeyboardEvent, ReactNode } from "react";

import { cn } from "@/utils/cn";

export type TabItem<Id extends string> = {
  id: Id;
  label: string;
  badge?: ReactNode;
};

type TabsProps<Id extends string> = {
  label: string;
  idPrefix: string;
  tabs: TabItem<Id>[];
  activeTab: Id;
  onChange: (tab: Id) => void;
  className?: string;
};

export function Tabs<Id extends string>({ label, idPrefix, tabs, activeTab, onChange, className }: TabsProps<Id>) {
  function moveBetweenTabs(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    const lastIndex = tabs.length - 1;
    let nextIndex: number;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = lastIndex;
    } else {
      return;
    }
    event.preventDefault();
    onChange(tabs[nextIndex].id);
    const tabButtons = event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]");
    tabButtons[nextIndex]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className={cn("flex w-full", className)} onKeyDown={moveBetweenTabs}>
      {tabs.map((tab, index) => {
        const isActive = tab.id === activeTab;
        const number = String(index + 1).padStart(2, "0");
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={tabId(idPrefix, tab.id)}
            aria-controls={panelId(idPrefix, tab.id)}
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              "group flex h-11 min-w-0 flex-1 items-center gap-2 border-b border-line text-left text-base",
              "transition-colors duration-150 ease-out focus-visible:-outline-offset-2 aria-selected:border-fg",
            )}
          >
            <span aria-hidden="true" className="font-mono text-fg-muted tabular-nums">
              {number}
            </span>
            <span className="truncate text-fg-secondary group-hover:text-fg group-aria-selected:text-fg">
              {tab.label}
            </span>
            {tab.badge !== undefined && (
              <span className="font-mono text-xs text-fg-muted tabular-nums">{tab.badge}</span>
            )}
          </button>
        );
      })}
    </div>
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
