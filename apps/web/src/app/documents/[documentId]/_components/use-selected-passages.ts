import { useCallback, useState } from "react";

import { appendSelectedPassage } from "@/features/chat/utils/selected-passages";
import type { ReaderPassage } from "@/types/api";

export function useSelectedPassages() {
  const [selections, setSelections] = useState<ReaderPassage[]>([]);

  const capture = useCallback(
    (passage: ReaderPassage) => {
      const result = appendSelectedPassage(selections, passage);
      if (typeof result === "string") {
        return result;
      }
      setSelections(result);
    },
    [selections],
  );

  function remove(passage: ReaderPassage) {
    setSelections((list) => list.filter((item) => item !== passage));
  }

  return { selections, capture, remove };
}
