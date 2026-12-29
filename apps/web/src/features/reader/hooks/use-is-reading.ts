import { createContext, use } from "react";

export const IsReadingContext = createContext(false);

export function useIsReading() {
  return use(IsReadingContext);
}
