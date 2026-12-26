import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FormActions } from "../form-actions";

test("Cancel comes before the main action", () => {
  render(<FormActions submitLabel="Save" onCancel={() => {}} />);

  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Cancel", "Save"]);
});

test("the main action submits its form and Cancel does not", async () => {
  const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
  const onCancel = vi.fn();
  render(
    <form onSubmit={onSubmit}>
      <FormActions submitLabel="Save" onCancel={onCancel} />
    </form>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(onSubmit).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSubmit).toHaveBeenCalledOnce();
});
