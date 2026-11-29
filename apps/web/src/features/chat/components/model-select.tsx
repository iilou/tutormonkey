"use client";

import type { ChatModel } from "@/types/api";

type ModelSelectProps = {
  models: ChatModel[];
  selectedModel: ChatModel | undefined;
  onSelect: (modelId: string) => void;
  emptyLabel: string;
};

export function ModelSelect({ models, selectedModel, onSelect, emptyLabel }: ModelSelectProps) {
  const modelsByTier = Map.groupBy(models, (model) => model.tier);

  return (
    <div className="space-y-1">
      <label className="sr-only" htmlFor="chat-model">
        Model
      </label>
      <div className="relative">
        <select
          id="chat-model"
          className="field w-full min-w-0 appearance-none rounded-lg bg-secondary ps-3 pe-8 text-xs font-medium accent-muted-foreground enabled:cursor-pointer enabled:hover:bg-foreground/10 [&_option]:bg-card [&_option]:text-foreground [&_optgroup]:bg-card [&_optgroup]:text-foreground"
          value={selectedModel?.id ?? ""}
          disabled={models.length === 0}
          onChange={(event) => onSelect(event.target.value)}
        >
          {models.length === 0 && <option value="">{emptyLabel}</option>}
          {Array.from(modelsByTier, ([tier, tierModels]) => (
            <optgroup key={tier} label={tier}>
              {tierModels.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute end-3 top-1/2 size-1.5 -translate-y-2/3 rotate-45 border-e border-b border-muted-foreground"
        />
      </div>
    </div>
  );
}
