import type { ReactNode } from "react";

import type { Composer } from "../hooks/use-composer";
import { ModelSelect } from "./model-select";
import { ScopeSelect } from "./scope-select";

type ComposerControlsProps = {
  composer: Composer;
  modelIcon?: ReactNode;
};

export function ComposerControls({ composer, modelIcon }: ComposerControlsProps) {
  let emptyModelLabel = "No models available";
  if (composer.modelsQuery.isPending) {
    emptyModelLabel = "Loading models…";
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <ModelSelect
        models={composer.models}
        selectedModel={composer.model}
        onSelect={composer.selectModel}
        emptyLabel={emptyModelLabel}
        leadingIcon={modelIcon}
      />
      <ScopeSelect selectedScope={composer.scope} onSelect={composer.selectScope} />
    </div>
  );
}
