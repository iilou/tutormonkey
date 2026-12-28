import { useState } from "react";

export type QuestionFocus = {
  isRequested: boolean;
  onFocused: () => void;
};

export function useQuestionFocus(request: number, hasNoQuestionBox: boolean): QuestionFocus {
  const [handledRequest, setHandledRequest] = useState(0);
  const isRequested = request !== handledRequest;

  if (isRequested && hasNoQuestionBox) {
    setHandledRequest(request);
  }

  return { isRequested, onFocused: () => setHandledRequest(request) };
}
