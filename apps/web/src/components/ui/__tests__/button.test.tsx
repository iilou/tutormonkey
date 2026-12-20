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

test("a link button is inline, underlined and has no fixed height", () => {
  render(<Button variant="link">Retry</Button>);

  const button = screen.getByRole("button", { name: "Retry" });
  expect(button).toHaveClass("underline", "h-auto", "px-0");
  expect(button).not.toHaveClass("h-8", "rounded-full");
});

test("only primary buttons are fully rounded", () => {
  render(
    <>
      <Button variant="primary">Send</Button>
      <Button variant="secondary">Cancel</Button>
    </>,
  );

  expect(screen.getByRole("button", { name: "Send" })).toHaveClass("rounded-full");
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveClass("rounded-control");
});

test("tray buttons use the bar radius to match the bars beside them", () => {
  render(<Button variant="tray">Profile</Button>);

  const button = screen.getByRole("button", { name: "Profile" });
  expect(button).toHaveClass("rounded-bar");
  expect(button).not.toHaveClass("rounded-control");
});
