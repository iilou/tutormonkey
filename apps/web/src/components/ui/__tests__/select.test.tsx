import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Select } from "../select";

function renderSelect() {
  const onChange = vi.fn();
  render(
    <Select
      label="Theme"
      value="light"
      onChange={onChange}
      options={[
        { value: "dark", label: "Dark" },
        { value: "light", label: "Light" },
      ]}
    />,
  );
  const trigger = screen.getByRole("button", { name: "Theme: Light" });
  return { onChange, trigger };
}

test("marks the current option in the open list", async () => {
  const { trigger } = renderSelect();

  await userEvent.click(trigger);

  const currentOption = screen.getByRole("menuitem", { name: "Light" });
  const otherOption = screen.getByRole("menuitem", { name: "Dark" });
  expect(currentOption).toHaveAttribute("aria-current", "true");
  expect(otherOption).not.toHaveAttribute("aria-current");
  expect(within(currentOption).queryByLabelText("Selected")).not.toBeInTheDocument();
});

test("reports the chosen value", async () => {
  const { onChange, trigger } = renderSelect();
  await userEvent.click(trigger);

  await userEvent.click(screen.getByRole("menuitem", { name: "Dark" }));

  expect(onChange).toHaveBeenCalledExactlyOnceWith("dark");
});

test("the container trigger shows its prefix, the value and the open state", async () => {
  render(
    <Select
      label="Sort documents"
      variant="container"
      prefix="Sort"
      value="name"
      onChange={() => {}}
      options={[
        { value: "newest", label: "Newest", icon: <svg data-testid="newest-icon" /> },
        { value: "name", label: "Name", icon: <svg data-testid="name-icon" /> },
      ]}
    />,
  );
  const trigger = screen.getByRole("button", { name: "Sort documents: Name" });
  expect(trigger).toHaveTextContent("SortName");
  expect(trigger).toHaveAttribute("aria-expanded", "false");

  await userEvent.click(trigger);

  expect(trigger).toHaveAttribute("aria-expanded", "true");
  const newestOption = screen.getByRole("menuitem", { name: "Newest" });
  expect(within(newestOption).getByTestId("newest-icon")).toBeInTheDocument();
});

test("arrow keys and Enter choose an option, Escape closes", async () => {
  const { onChange, trigger } = renderSelect();
  trigger.focus();

  await userEvent.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Light" })).toHaveFocus();
  await userEvent.keyboard("{ArrowUp}{Enter}");

  expect(onChange).toHaveBeenCalledExactlyOnceWith("dark");

  await userEvent.click(trigger);
  await userEvent.keyboard("{Escape}");
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveFocus();
});
