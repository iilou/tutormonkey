import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import type { MessageScope } from "@/types/api";

import { ScopeSelect } from "../components/scope-select";

function ScopeHarness() {
  const [scope, setScope] = useState<MessageScope>("course");
  return <ScopeSelect selectedScope={scope} onSelect={setScope} />;
}

test("offers Course, Global, Self and None, in that order", async () => {
  render(<ScopeHarness />);

  await userEvent.click(screen.getByRole("button", { name: "Scope: Course" }));
  const labels = screen.getAllByRole("menuitem").map((item) => item.querySelector(".truncate")?.textContent);

  expect(labels).toEqual(["Course", "Global", "Self", "None"]);
});

test("shows the chosen scope on the trigger", async () => {
  render(<ScopeHarness />);

  await userEvent.click(screen.getByRole("button", { name: "Scope: Course" }));
  await userEvent.click(screen.getByRole("menuitem", { name: /Self/ }));

  expect(screen.getByRole("button", { name: "Scope: Self" })).toBeInTheDocument();
});
