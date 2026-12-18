"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

import { Menu, type MenuItem } from "@/components/ui/menu";
import type { ChatModel } from "@/types/api";

import { CostIcon } from "./cost-icon";

type ModelSelectProps = {
  models: ChatModel[];
  selectedModel: ChatModel | undefined;
  onSelect: (modelId: string) => void;
  emptyLabel: string;
  leadingIcon?: ReactNode;
};

export function ModelSelect({ models, selectedModel, onSelect, emptyLabel, leadingIcon }: ModelSelectProps) {
  const items: MenuItem[] = models.map((model) => ({
    label: model.label,
    detail: model.tier,
    icon: <CostIcon level={model.cost_level} />,
    checked: model.id === selectedModel?.id,
    onSelect: () => onSelect(model.id),
  }));
  const triggerText = selectedModel?.label ?? emptyLabel;

  return (
    <Menu
      items={items}
      disabled={models.length === 0}
      triggerLabel={`Model: ${triggerText}`}
      variant="raised"
      className="max-w-full pr-2 pl-2.5 text-xs"
      trigger={
        <>
          {leadingIcon}
          <span className="truncate">{triggerText}</span>
          <ChevronDown className="text-fg-muted" />
        </>
      }
    />
  );
}
