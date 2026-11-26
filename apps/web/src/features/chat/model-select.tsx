import { useState } from "react";

import type { ChatModel } from "./types";
import { useApiQuery } from "@/lib/api/use-api-query";

export function useModelSelection() {
  const { result, retry } = useApiQuery<ChatModel[]>("/api/models");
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
      <select
        id="chat-model"
        className="field w-full min-w-0 cursor-pointer border-transparent bg-transparent text-xs hover:border-border"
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
      {retry && (
        <button type="button" className="underline" onClick={retry}>Retry models</button>
      )}
    </div>
  );
}
