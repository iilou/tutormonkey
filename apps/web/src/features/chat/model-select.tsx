import { useState } from "react";

import type { ChatModel } from "./types";
import { useApiQuery } from "@/lib/api/use-api-query";

export function useModelSelection() {
  const { result, refresh: retry } = useApiQuery<ChatModel[]>("/api/models");
  const [selected, setSelected] = useState("");
  const models = result.status === "ready" ? result.data : [];
  const unavailable = result.status === "loading" ? "Loading models…"
    : result.status === "error" ? "Models unavailable" : "No models available";
  const model = models.find((item) => item.id === selected) ?? models[0];
  return { models, model, setSelected, unavailable, retry: result.status === "error" ? retry : undefined };
}

export function ModelSelect({ models, model, setSelected, unavailable, retry }: ReturnType<typeof useModelSelection>) {
  const groups = Map.groupBy(models, (item) => item.tier);
  return (
    <div className="space-y-1">
      <label className="sr-only" htmlFor="chat-model">Model</label>
      <div className="relative">
        <select
          id="chat-model"
          className="field w-full min-w-0 appearance-none rounded-lg bg-secondary ps-3 pe-8 text-xs font-medium accent-muted-foreground enabled:cursor-pointer enabled:hover:bg-foreground/10 [&_option]:bg-card [&_option]:text-foreground [&_optgroup]:bg-card [&_optgroup]:text-foreground"
          value={model?.id ?? ""}
          disabled={models.length === 0}
          onChange={(event) => setSelected(event.target.value)}
        >
          {models.length === 0 && <option value="">{unavailable}</option>}
          {Array.from(groups, ([tier, items]) => (
            <optgroup key={tier} label={tier}>
              {items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </optgroup>
          ))}
        </select>
        <span aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 size-1.5 -translate-y-2/3 rotate-45 border-e border-b border-muted-foreground" />
      </div>
      {retry && (
        <button type="button" className="underline" onClick={retry}>Retry models</button>
      )}
    </div>
  );
}
