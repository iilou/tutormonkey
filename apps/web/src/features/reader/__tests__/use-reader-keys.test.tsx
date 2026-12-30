import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";

import { useReaderKeys } from "../hooks/use-reader-keys";

function makeActions() {
  return {
    previousPage: vi.fn(),
    nextPage: vi.fn(),
    zoomOut: vi.fn(),
    zoomIn: vi.fn(),
    openFind: vi.fn(), close: vi.fn(() => false),
  };
}

function Harness({ actions }: { actions: ReturnType<typeof makeActions> }) {
  const target = useRef<HTMLDivElement>(null);
  useReaderKeys(target, actions);
  return (
    <div ref={target}>
      <button type="button">Page</button>
      <input aria-label="Find" />
    </div>
  );
}

function renderHarness() {
  const actions = makeActions();
  render(<Harness actions={actions} />);
  return { actions, page: screen.getByRole("button", { name: "Page" }), field: screen.getByLabelText("Find") };
}

test.each([
  [",", "previousPage"],
  [".", "nextPage"],
  ["-", "zoomOut"],
  ["=", "zoomIn"],
  ["f", "openFind"],
] as const)("%s calls %s", (key, action) => {
  const { actions, page } = renderHarness();

  const wasNotPrevented = fireEvent.keyDown(page, { key });

  expect(actions[action]).toHaveBeenCalledOnce();
  expect(wasNotPrevented).toBe(false);
});

test.each(["=", "-"])("ctrl+%s is left to the browser", (key) => {
  const { actions, page } = renderHarness();

  const wasNotPrevented = fireEvent.keyDown(page, { key, ctrlKey: true });

  expect(actions.zoomIn).not.toHaveBeenCalled();
  expect(actions.zoomOut).not.toHaveBeenCalled();
  expect(wasNotPrevented).toBe(true);
});

test("keys typed into a field do nothing", () => {
  const { actions, field } = renderHarness();

  for (const key of ["f", ",", ".", "-", "="]) {
    fireEvent.keyDown(field, { key });
  }

  expect(Object.values(actions).every((action) => action.mock.calls.length === 0)).toBe(true);
});

test("F with caps lock opens find", () => {
  const { actions, page } = renderHarness();

  fireEvent.keyDown(page, { key: "F" });

  expect(actions.openFind).toHaveBeenCalledOnce();
});

test("holding f opens find once", () => {
  const { actions, page } = renderHarness();

  fireEvent.keyDown(page, { key: "f" });
  fireEvent.keyDown(page, { key: "f", repeat: true });

  expect(actions.openFind).toHaveBeenCalledOnce();
});

test("other keys are left alone", () => {
  const { actions, page } = renderHarness();

  const wasNotPrevented = fireEvent.keyDown(page, { key: "ArrowRight" });

  expect(wasNotPrevented).toBe(true);
  expect(actions.nextPage).not.toHaveBeenCalled();
});
