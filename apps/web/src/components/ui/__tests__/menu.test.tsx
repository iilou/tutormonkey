import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";

import { Menu } from "../menu";
import { placeMenu, placeMenuAtPoint } from "../use-popover";

function boxOf(menu: HTMLElement, size: { width: number; height: number }) {
  const left = Number.parseFloat(menu.style.left);
  const top =
    menu.style.top === "auto"
      ? window.innerHeight - Number.parseFloat(menu.style.bottom) - size.height
      : Number.parseFloat(menu.style.top);
  return { left, right: left + size.width, top, bottom: top + size.height };
}

function expectInsideWindow(box: ReturnType<typeof boxOf>) {
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
}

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
  expect(Number.parseFloat(menu.style.left)).toBeLessThanOrEqual(120);
  expect(Number.parseFloat(menu.style.top)).toBeGreaterThanOrEqual(80);
});

test("a disabled context area lets the browser menu through", () => {
  render(<ContextHarness isContextMenuDisabled />);

  const wasNotCancelled = fireEvent.contextMenu(screen.getByTestId("area"), { clientX: 120, clientY: 80 });

  expect(wasNotCancelled).toBe(true);
  expect(screen.queryByRole("menuitem", { name: "Rename" })).not.toBeInTheDocument();
});

test.each([
  { x: 1000, y: 700 },
  { x: window.innerWidth, y: window.innerHeight },
  { x: 0, y: 0 },
  { x: 5, y: window.innerHeight - 5 },
])("a menu opened at $x,$y stays inside the window", (point) => {
  const size = { width: 176, height: 120 };
  const menu = document.createElement("div");
  vi.spyOn(menu, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, size.width, size.height));

  placeMenuAtPoint(menu, point);

  expectInsideWindow(boxOf(menu, size));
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

test.each([
  { align: "start" as const, triggerLeft: window.innerWidth - 50 },
  { align: "start" as const, triggerLeft: -30 },
  { align: "end" as const, triggerLeft: 16 },
  { align: "end" as const, triggerLeft: window.innerWidth - 50 },
])("a $align-aligned menu from a trigger at $triggerLeft stays inside the window", ({ align, triggerLeft }) => {
  const size = { width: 320, height: 100 };
  const menu = document.createElement("div");
  const trigger = document.createElement("button");
  vi.spyOn(menu, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, size.width, size.height));
  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(triggerLeft, 10, 40, 24));

  placeMenu(menu, trigger, align);

  expectInsideWindow(boxOf(menu, size));
});

test("a menu with no room below its trigger opens above it and stays inside the window", () => {
  const size = { width: 200, height: 120 };
  const menu = document.createElement("div");
  const trigger = document.createElement("button");
  vi.spyOn(menu, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, size.width, size.height));
  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(
    new DOMRect(20, window.innerHeight - 30, 80, 24),
  );

  placeMenu(menu, trigger, "start");

  const box = boxOf(menu, size);
  expectInsideWindow(box);
  expect(box.bottom).toBeLessThanOrEqual(window.innerHeight - 30);
});

test("an open menu follows its trigger on scroll and resize, and stops once closed", async () => {
  const { trigger } = renderMenu();
  const triggerBox = { top: 10 };
  vi.spyOn(trigger, "getBoundingClientRect").mockImplementation(() => new DOMRect(20, triggerBox.top, 80, 24));
  await userEvent.click(trigger);
  const menu = screen.getByRole("menu");
  const initialTop = Number.parseFloat(menu.style.top);
  expect(initialTop).toBeGreaterThanOrEqual(10);

  triggerBox.top = 100;
  fireEvent.scroll(document.body);
  const afterScroll = Number.parseFloat(menu.style.top);
  expect(afterScroll).toBeGreaterThan(initialTop);

  triggerBox.top = 200;
  fireEvent(window, new Event("resize"));
  const afterResize = Number.parseFloat(menu.style.top);
  expect(afterResize).toBeGreaterThan(afterScroll);

  await userEvent.keyboard("{Escape}");
  triggerBox.top = 300;
  fireEvent(window, new Event("resize"));
  expect(Number.parseFloat(menu.style.top)).toBe(afterResize);
});

test("marks the checked item as current with a checkmark", async () => {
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
  expect(first.querySelector("svg")).not.toBeNull();
  expect(screen.getByRole("menuitem", { name: "Second" }).querySelector("svg")).toBeNull();
  expect(screen.getByRole("menuitem", { name: "Second" })).not.toHaveAttribute("aria-current");
  expect(screen.queryByLabelText("Selected")).not.toBeInTheDocument();
});

test("a divider separates items that start a new group, and arrows skip it", async () => {
  render(
    <Menu
      trigger="Chat"
      items={[
        { label: "Cells", onSelect: () => {} },
        { label: "Rename chat", onSelect: () => {}, startsGroup: true },
        { label: "Delete chat", onSelect: () => {} },
      ]}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Chat" }));

  expect(screen.getAllByRole("separator")).toHaveLength(1);
  expect(screen.getByRole("separator").nextElementSibling).toHaveTextContent("Rename chat");
  await userEvent.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Rename chat" })).toHaveFocus();
});

test("a menu stays above the phone keyboard", () => {
  const visibleHeight = 300;
  vi.stubGlobal("visualViewport", { offsetTop: 0, height: visibleHeight });
  onTestFinished(() => void vi.unstubAllGlobals());
  const size = { width: 200, height: 120 };
  const menu = document.createElement("div");
  const trigger = document.createElement("button");
  vi.spyOn(menu, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, size.width, size.height));
  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 240, 80, 24));

  placeMenu(menu, trigger, "start");

  expect(boxOf(menu, size).bottom).toBeLessThanOrEqual(240);
});
