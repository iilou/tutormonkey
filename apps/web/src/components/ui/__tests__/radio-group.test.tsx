import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { RadioGroup } from "../radio-group";

function Example({ disabled }: { disabled?: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  const options = [
    { id: "A", label: "First" },
    { id: "B", label: "Second" },
  ];
  return <RadioGroup label="Pick one" options={options} value={value} onChange={setValue} disabled={disabled} />;
}

test("options can be chosen by click and with the arrow keys", async () => {
  render(<Example />);
  expect(screen.getByRole("group", { name: "Pick one" })).toBeInTheDocument();

  await userEvent.click(screen.getByText("First"));
  expect(screen.getByRole("radio", { name: "First" })).toBeChecked();

  await userEvent.keyboard("{ArrowDown}");
  expect(screen.getByRole("radio", { name: "Second" })).toBeChecked();
});

test("disabled options can't be chosen", async () => {
  render(<Example disabled />);

  await userEvent.click(screen.getByText("First"));

  expect(screen.getByRole("radio", { name: "First" })).not.toBeChecked();
});
