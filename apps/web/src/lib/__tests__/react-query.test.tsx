import { useMutation } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FormError } from "@/components/ui/form-error";
import { renderWithQueryClient } from "@/testing/test-utils";

function Action({ showsErrorInForm, failure }: { showsErrorInForm?: boolean; failure: unknown }) {
  const action = useMutation({ mutationFn: () => Promise.reject(failure), meta: { showsErrorInForm } });
  return (
    <section aria-label="Form">
      <button onClick={() => action.mutate()}>Save</button>
      {showsErrorInForm && <FormError message={action.error?.message} />}
    </section>
  );
}

test("a failed action notifies without its own error code", async () => {
  renderWithQueryClient(<Action failure={new Error("Course not found.")} />);

  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Course not found.");
  expect(screen.getByRole("region", { name: "Form" })).not.toContainElement(alert);
});

test("a failed form shows its error once, in the form", async () => {
  renderWithQueryClient(<Action showsErrorInForm failure={new Error("That name is taken.")} />);

  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("That name is taken.");
  expect(screen.getByRole("region", { name: "Form" })).toContainElement(alert);
});

test("a failure with no message still says something", async () => {
  renderWithQueryClient(<Action failure={null} />);

  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
});
