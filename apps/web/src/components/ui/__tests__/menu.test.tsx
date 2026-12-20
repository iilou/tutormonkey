import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";

import { Menu } from "../menu";
import { placeMenu, placeMenuAtPoint } from "../use-popover";

function ContextHarness({ isContextMenuDisabled = false }: { isContextMenuDisabled?: boolean }) {
  const areaRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={areaRef} data-testid="area">
      <Menu
        trigger="Actions"
        contextAreaRef={areaRef}
        isContextMenuDisabled={isContextMenuDisabled}
        items={[{ label: "Rename", onSelect: vi.fn() }]}
      />
    </div>
  );
}

test("right-clicking the context area opens the menu at the pointer", () => {
  render(<ContextHarness />);

  fireEvent.contextMenu(screen.getByTestId("area"), { clientX: 120, clientY: 80 });

  const menu = screen.getByRole("menu");
  expect(screen.getByRole("menuitem", { name: "Rename" })).toHaveFocus();
  expect(menu.style.left).toBe("120px");
  expect(menu.style.top).toBe("84px");
});

test("a disabled context area lets the browser menu through", () => {
  render(<ContextHarness isContextMenuDisabled />);

  const wasNotCancelled = fireEvent.contextMenu(screen.getByTestId("area"), { clientX: 120, clientY: 80 });

  expect(wasNotCancelled).toBe(true);
  expect(screen.queryByRole("menuitem", { name: "Rename" })).not.toBeInTheDocument();
});

test("placeMenuAtPoint keeps the menu inside the window", () => {
  const menu = document.createElement("div");
  menu.getBoundingClientRect = () => ({ width: 176, height: 120 }) as DOMRect;
  const windowSize = { width: window.innerWidth, height: window.innerHeight };
  window.innerWidth = 1024;
  window.innerHeight = 768;

  placeMenuAtPoint(menu, { x: 1000, y: 700 });

  expect(menu.style.left).toBe("840px");
  expect(menu.style.bottom).toBe("72px");
  window.innerWidth = windowSize.width;
  window.innerHeight = windowSize.height;
});

function renderMenu() {
  const onSelectFast = vi.fn();
  const onSelectSmart = vi.fn();
  render(
    <Menu
      trigger="Select model"
      items={[
        { label: "Fast", onSelect: onSelectFast, checked: true },
        { label: "Smart", onSelect: onSelectSmart },
      ]}
    />,
  );
  const trigger = screen.getByRole("button", { name: "Select model" });
  return { onSelectFast, onSelectSmart, trigger };
}

test("opens and focuses the first item", async () => {
  const { trigger } = renderMenu();

  await userEvent.click(trigger);

  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("menuitem", { name: /Fast/ })).toHaveFocus();
});

test("selecting an item fires it and closes the menu", async () => {
  const { onSelectSmart, trigger } = renderMenu();
  await userEvent.click(trigger);

  await userEvent.click(screen.getByRole("menuitem", { name: "Smart" }));

  expect(onSelectSmart).toHaveBeenCalledOnce();
  expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test("arrow keys move between items", async () => {
  const { trigger } = renderMenu();
  await userEvent.click(trigger);

  await userEvent.keyboard("{ArrowDown}");

  expect(screen.getByRole("menuitem", { name: "Smart" })).toHaveFocus();
});

test("opens on the checked item", async () => {
  render(
    <Menu
      trigger="Select model"
      items={[
        { label: "Fast", onSelect: vi.fn() },
        { label: "Smart", onSelect: vi.fn(), checked: true },
      ]}
    />,
  );

  await userEvent.click(screen.getByRole("button", { name: "Select model" }));

  expect(screen.getByRole("menuitem", { name: /Smart/ })).toHaveFocus();
});

test.each(["{ArrowDown}", "{ArrowUp}"])("%s on the trigger opens the menu", async (arrowKey) => {
  const { onSelectFast, trigger } = renderMenu();
  trigger.focus();

  await userEvent.keyboard(arrowKey);

  expect(screen.getByRole("menuitem", { name: /Fast/ })).toHaveFocus();
  expect(onSelectFast).not.toHaveBeenCalled();
});

test("typing a letter cycles through the items that start with it", async () => {
  render(
    <Menu
      trigger="Select model"
      items={[
        { label: "Fast", onSelect: vi.fn() },
        { label: "Smart", onSelect: vi.fn() },
        { label: "Slow", onSelect: vi.fn() },
      ]}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Select model" }));

  await userEvent.keyboard("s");
  expect(screen.getByRole("menuitem", { name: "Smart" })).toHaveFocus();

  await userEvent.keyboard("S");
  expect(screen.getByRole("menuitem", { name: "Slow" })).toHaveFocus();

  await userEvent.keyboard("s");
  expect(screen.getByRole("menuitem", { name: "Smart" })).toHaveFocus();
});

test("escape closes the menu", async () => {
  const { trigger } = renderMenu();
  await userEvent.click(trigger);

  await userEvent.keyboard("{Escape}");

  expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveFocus();
});

test("keeps a start-aligned menu inside the window", () => {
  const menu = document.createElement("div");
  const trigger = document.createElement("button");
  vi.spyOn(menu, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 320, 100));
  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(window.innerWidth - 50, 10, 40, 24));

  placeMenu(menu, trigger, "start");

  expect(menu.style.left).toBe(`${window.innerWidth - 320 - 8}px`);
});

test("lines an end-aligned menu up with the trigger's right edge", () => {
  const menu = document.createElement("div");
  const trigger = document.createElement("button");
  vi.spyOn(menu, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 100));
  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(500, 10, 80, 40));

  placeMenu(menu, trigger, "end");

  expect(menu.style.left).toBe("380px");
});

test("keeps an end-aligned menu wider than its trigger inside the window", () => {
  const menu = document.createElement("div");
  const trigger = document.createElement("button");
  vi.spyOn(menu, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 100));
  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(16, 10, 80, 40));

  placeMenu(menu, trigger, "end");

  expect(menu.style.left).toBe("8px");
});

test("an open menu follows its trigger on scroll and resize, and stops once closed", async () => {
  const { trigger } = renderMenu();
  const triggerBox = { top: 10 };
  vi.spyOn(trigger, "getBoundingClientRect").mockImplementation(() => new DOMRect(20, triggerBox.top, 80, 24));
  await userEvent.click(trigger);
  const menu = screen.getByRole("menu");
  expect(menu.style.top).toBe("38px");

  triggerBox.top = 100;
  fireEvent.scroll(document.body);
  expect(menu.style.top).toBe("128px");

  triggerBox.top = 200;
  fireEvent(window, new Event("resize"));
  expect(menu.style.top).toBe("228px");

  await userEvent.keyboard("{Escape}");
  triggerBox.top = 300;
  fireEvent(window, new Event("resize"));
  expect(menu.style.top).toBe("228px");
});

test("the trigger uses the given button variant", () => {
  render(<Menu trigger="Model" variant="raised" items={[]} />);

  expect(screen.getByRole("button", { name: "Model" })).toHaveClass("bg-active");
});

test("marks the checked item as current with an accent checkmark", async () => {
  render(
    <Menu
      trigger="Conversation"
      items={[
        { label: "First", onSelect: vi.fn(), checked: true },
        { label: "Second", onSelect: vi.fn() },
      ]}
    />,
  );

  await userEvent.click(screen.getByRole("button", { name: "Conversation" }));

  const first = screen.getByRole("menuitem", { name: "First" });
  expect(first).toHaveAttribute("aria-current", "true");
  expect(first).toHaveClass("text-fg");
  expect(first.querySelector("svg.text-accent")).not.toBeNull();
  expect(screen.getByRole("menuitem", { name: "Second" }).querySelector("svg")).toBeNull();
  expect(screen.getByRole("menuitem", { name: "Second" })).not.toHaveAttribute("aria-current");
  expect(screen.queryByLabelText("Selected")).not.toBeInTheDocument();
});

test("lines up icons, labels and details in shared columns", async () => {
  render(
    <Menu
      trigger="Scope"
      items={[
        { label: "Global", detail: "All documents", icon: <svg />, onSelect: vi.fn() },
        { label: "MAT 2141 test 2", onSelect: vi.fn() },
      ]}
    />,
  );

  await userEvent.click(screen.getByRole("button", { name: "Scope" }));

  const items = screen.getAllByRole("menuitem");
  expect(items[0].parentElement).toHaveClass("grid", "grid-cols-[auto_minmax(0,1fr)_auto]");
  for (const item of items) {
    expect(item).toHaveClass("col-span-full", "grid-cols-subgrid");
    expect(item.children).toHaveLength(3);
  }
  expect(screen.getByText("MAT 2141 test 2")).toHaveAttribute("title", "MAT 2141 test 2");
});
