"use client";

import { ChevronDown, CircleSlash, FileText, Globe, Library } from "lucide-react";
import type { ReactNode } from "react";

import { Menu, type MenuItem } from "@/components/ui/menu";

import { courseScopeId } from "../utils/chat-scope";

export type ScopeCourse = {
  id: string;
  name: string;
};

type ScopeOption = {
  id: string;
  label: string;
  detail?: string;
  icon: ReactNode;
};

export const DEFAULT_SCOPE_ID = "global";

const FIXED_SCOPES: ScopeOption[] = [
  { id: "global", label: "Global", detail: "All documents", icon: <Globe /> },
  { id: "self", label: "Self", detail: "This document", icon: <FileText /> },
  { id: "none", label: "None", detail: "No sources", icon: <CircleSlash /> },
];

type ScopeSelectProps = {
  courses: ScopeCourse[];
  selectedScopeId: string;
  onSelect: (scopeId: string) => void;
};

export function ScopeSelect({ courses, selectedScopeId, onSelect }: ScopeSelectProps) {
  const courseScopes: ScopeOption[] = courses.map((course) => ({
    id: courseScopeId(course.id),
    label: course.name,
    icon: <Library />,
  }));
  const scopes = [...FIXED_SCOPES, ...courseScopes];
  const selectedScope = scopes.find((scope) => scope.id === selectedScopeId) ?? FIXED_SCOPES[0];
  const items: MenuItem[] = scopes.map((scope) => ({
    label: scope.label,
    detail: scope.detail,
    icon: scope.icon,
    checked: scope.id === selectedScope.id,
    onSelect: () => onSelect(scope.id),
  }));

  return (
    <Menu
      items={items}
      triggerLabel={`Scope: ${selectedScope.label}`}
      variant="ghost"
      className="max-w-40 min-w-0 shrink pr-2 pl-2.5 text-xs"
      trigger={
        <>
          {selectedScope.icon}
          <span className="truncate">{selectedScope.label}</span>
          <ChevronDown className="text-fg-muted" />
        </>
      }
    />
  );
}
