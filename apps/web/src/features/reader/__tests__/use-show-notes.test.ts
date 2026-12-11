import { act, renderHook } from "@testing-library/react";

import { useShowNotes } from "../hooks/use-show-notes";

afterEach(() => localStorage.clear());

test("shows notes by default", () => {
  const { result } = renderHook(() => useShowNotes());

  expect(result.current[0]).toBe(true);
});

test("remembers hiding notes", () => {
  const first = renderHook(() => useShowNotes());

  act(() => first.result.current[1](false));
  const second = renderHook(() => useShowNotes());

  expect(first.result.current[0]).toBe(false);
  expect(second.result.current[0]).toBe(false);
});
