import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { Button, ButtonLink, IconButton } from "../button";

test("renders a link when given an href", () => {
  render(<ButtonLink href="/library">Library</ButtonLink>);

  expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
});

test("a disabled button does not fire", async () => {
  const onClick = vi.fn();
  render(
    <Button disabled onClick={onClick}>
      Save
    </Button>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(onClick).not.toHaveBeenCalled();
});

test("the keyboard hint is not part of the accessible name", () => {
  render(<Button hint="G">Get started</Button>);

  expect(screen.getByRole("button", { name: "Get started" })).toBeInTheDocument();
});

test("an icon button is named by its label", () => {
  render(<IconButton label="Close panel">x</IconButton>);

  expect(screen.getByRole("button", { name: "Close panel" })).toBeInTheDocument();
});

test("a button's corner radius can be overridden", () => {
  render(<Button className="rounded-control">Save</Button>);

  const button = screen.getByRole("button", { name: "Save" });
  expect(button).toHaveClass("rounded-control");
  expect(button).not.toHaveClass("rounded-full");
});
