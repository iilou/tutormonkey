"use client";

import type { ComponentProps, ReactNode } from "react";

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
  return (
    <div role="tablist" aria-label={label} className={cn("flex w-full", className)}>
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
            onClick={() => onChange(tab.id)}
            className={cn(
              "group flex h-11 min-w-0 flex-1 items-center gap-2 border-b border-line text-left text-base font-medium",
              "transition-colors duration-150 ease-out focus-visible:-outline-offset-2 aria-selected:border-fg",
            )}
          >
            <span aria-hidden="true" className="text-fg-muted tabular-nums">
              {number}
            </span>
            <span className="truncate text-fg-secondary group-hover:text-fg group-aria-selected:text-fg">
              {tab.label}
            </span>
            {tab.badge !== undefined && (
              <span className="text-xs text-fg-muted tabular-nums">{tab.badge}</span>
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
