"use client";

import { ChevronDown, CircleSlash, FileText, Globe, Library } from "lucide-react";
import type { ReactNode } from "react";

import { Menu, type MenuItem } from "@/components/ui/menu";
import type { MessageScope } from "@/types/api";

type ScopeOption = {
  id: MessageScope;
  label: string;
  detail: string;
  icon: ReactNode;
};

const SCOPES: ScopeOption[] = [
  { id: "course", label: "Course", detail: "This course", icon: <Library /> },
  { id: "global", label: "Global", detail: "All documents", icon: <Globe /> },
  { id: "document", label: "Self", detail: "This document", icon: <FileText /> },
  { id: "none", label: "None", detail: "No sources", icon: <CircleSlash /> },
];

type ScopeSelectProps = {
  selectedScope: MessageScope;
  onSelect: (scope: MessageScope) => void;
};

export function ScopeSelect({ selectedScope, onSelect }: ScopeSelectProps) {
  const selected = SCOPES.find((scope) => scope.id === selectedScope) ?? SCOPES[0];
  const items: MenuItem[] = SCOPES.map((scope) => ({
    label: scope.label,
    detail: scope.detail,
    icon: scope.icon,
    checked: scope.id === selectedScope,
    onSelect: () => onSelect(scope.id),
  }));

  return (
    <Menu
      items={items}
      triggerLabel={`Scope: ${selected.label}`}
      variant="ghost"
      className="max-w-40 min-w-0 shrink pr-2 pl-2.5 text-xs"
      trigger={
        <>
          {selected.icon}
          <span className="truncate">{selected.label}</span>
          <ChevronDown className="text-fg-muted" />
        </>
      }
    />
  );
}
