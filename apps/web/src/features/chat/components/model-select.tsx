"use client";

import { ChevronDown } from "lucide-react";

import { Menu, type MenuItem } from "@/components/ui/menu";
import type { ChatModel } from "@/types/api";

type ModelSelectProps = {
  models: ChatModel[];
  selectedModel: ChatModel | undefined;
  onSelect: (modelId: string) => void;
  emptyLabel: string;
};

export function ModelSelect({ models, selectedModel, onSelect, emptyLabel }: ModelSelectProps) {
  const items: MenuItem[] = models.map((model) => ({
    label: `${model.label} · ${model.tier}`,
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
      className="h-6 max-w-full gap-1.5 pr-2 pl-2.5 text-xs [&_svg]:size-3"
      trigger={
        <>
          <span className="truncate">{triggerText}</span>
          <ChevronDown className="text-fg-muted" />
        </>
      }
    />
  );
}
