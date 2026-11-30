import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Menu } from "../menu";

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
