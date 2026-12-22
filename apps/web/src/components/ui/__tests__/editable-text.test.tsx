import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { EditableText } from "../editable-text";

function renderField(changes: Partial<Parameters<typeof EditableText>[0]> = {}) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<EditableText label="Name" value="Week 1" maxLength={50} onSave={onSave} isRequired {...changes} />);
  return { field: screen.getByRole("textbox", { name: "Name" }), onSave };
}

test("Enter saves the trimmed text on one line", async () => {
  const { field, onSave } = renderField();

  await userEvent.clear(field);
  await userEvent.type(field, "  Week   2 {Enter}");

  expect(onSave).toHaveBeenCalledExactlyOnceWith("Week 2");
  expect(field).not.toHaveFocus();
});

test("leaving the field saves", async () => {
  const { field, onSave } = renderField();

  await userEvent.type(field, "0");
  await userEvent.tab();

  expect(onSave).toHaveBeenCalledExactlyOnceWith("Week 10");
});

test("Escape puts the old text back without saving", async () => {
  const { field, onSave } = renderField();

  await userEvent.type(field, " draft{Escape}");

  expect(field).toHaveValue("Week 1");
  expect(onSave).not.toHaveBeenCalled();
});

test("unchanged or blank required text is not saved", async () => {
  const { field, onSave } = renderField();

  await userEvent.click(field);
  await userEvent.tab();
  await userEvent.clear(field);
  await userEvent.tab();

  expect(field).toHaveValue("Week 1");
  expect(onSave).not.toHaveBeenCalled();
});

test("optional text can be cleared", async () => {
  const { field, onSave } = renderField({ isRequired: false });

  await userEvent.clear(field);
  await userEvent.tab();

  expect(onSave).toHaveBeenCalledExactlyOnceWith("");
});

test("a failed save keeps the typed text, says why, and Escape gives up", async () => {
  const onSave = vi.fn().mockRejectedValue(new Error("That name is taken."));
  const { field } = renderField({ onSave });

  await userEvent.type(field, "0{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("That name is taken.");
  expect(field).toHaveValue("Week 10");

  await userEvent.type(field, "{Escape}");
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(field).toHaveValue("Week 1");
});
