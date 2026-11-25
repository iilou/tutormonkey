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
  return (
    <div className="space-y-1">
      <label className="block font-medium" htmlFor="chat-model">Model</label>
      <select
        id="chat-model"
        className="w-full rounded-md border border-input bg-background px-2 py-1"
        value={model?.id ?? ""}
        disabled={models.length === 0}
        onChange={(event) => setSelected(event.target.value)}
      >
        {models.length === 0 && <option value="">{unavailable}</option>}
        {models.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
      </select>
      {retry && (
        <button type="button" className="underline" onClick={retry}>Retry models</button>
      )}
    </div>
  );
}
