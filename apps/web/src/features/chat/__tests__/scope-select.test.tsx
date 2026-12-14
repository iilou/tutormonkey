import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { DEFAULT_SCOPE_ID, ScopeSelect } from "../components/scope-select";

function ScopeHarness() {
  const [scopeId, setScopeId] = useState(DEFAULT_SCOPE_ID);
  return (
    <ScopeSelect
      courses={[{ id: "c1", name: "MAT2141" }]}
      selectedScopeId={scopeId}
      onSelect={setScopeId}
    />
  );
}

test("starts on Global", () => {
  render(<ScopeHarness />);

  expect(screen.getByRole("button", { name: "Scope: Global" })).toBeInTheDocument();
});

test("offers Global, Self, None and the document's courses", async () => {
  render(<ScopeHarness />);

  await userEvent.click(screen.getByRole("button", { name: "Scope: Global" }));
  const labels = screen.getAllByRole("menuitem").map((item) => item.querySelector(".truncate")?.textContent);

  expect(labels).toEqual(["Global", "Self", "None", "MAT2141"]);
});

test("shows the chosen scope on the trigger", async () => {
  render(<ScopeHarness />);

  await userEvent.click(screen.getByRole("button", { name: "Scope: Global" }));
  await userEvent.click(screen.getByRole("menuitem", { name: /MAT2141/ }));

  expect(screen.getByRole("button", { name: "Scope: MAT2141" })).toBeInTheDocument();
});
