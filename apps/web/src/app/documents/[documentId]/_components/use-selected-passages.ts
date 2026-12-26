import { useState } from "react";

import { appendSelectedPassage } from "@/features/chat/utils/selected-passages";
import type { ReaderPassage } from "@/types/api";

export function useSelectedPassages() {
  const [selections, setSelections] = useState<ReaderPassage[]>([]);

  function capture(passage: ReaderPassage) {
    const result = appendSelectedPassage(selections, passage);
    if (typeof result === "string") {
      return result;
    }
    setSelections(result);
  }

  function remove(passage: ReaderPassage) {
    setSelections((list) => list.filter((item) => item !== passage));
  }

  return { selections, capture, remove };
}
