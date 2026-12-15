import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { changeEmail, changePassword } from "@/features/auth/account-actions";
import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ProfileForm } from "../profile-form";

vi.mock("@/features/auth/account-actions", () => ({ changeEmail: vi.fn(), changePassword: vi.fn() }));

const changeEmailAction = vi.mocked(changeEmail);
const changePasswordAction = vi.mocked(changePassword);

let sentUsernames: unknown[] = [];

beforeEach(() => {
  changeEmailAction.mockReset();
  changePasswordAction.mockReset();
  sentUsernames = [];
  server.use(
    http.get(`${API_URL}/profile`, () => HttpResponse.json({ username: "ada", avatar_url: null })),
    http.put(`${API_URL}/profile/username`, async ({ request }) => {
      const body = (await request.json()) as { username: string };
      sentUsernames.push(body);
      return HttpResponse.json({ username: body.username, avatar_url: null });
    }),
  );
});

async function renderForm() {
  renderWithQueryClient(<ProfileForm currentEmail="ada@example.com" />);
  await screen.findByDisplayValue("ada");
}

function saveButton() {
  return screen.getByRole("button", { name: "Save" });
}

function cancelButton() {
  return screen.getByRole("button", { name: "Cancel" });
}

test("save and cancel are off until something changes", async () => {
  await renderForm();

  expect(saveButton()).toBeDisabled();
  expect(cancelButton()).toBeDisabled();

  await userEvent.type(screen.getByLabelText("Username"), "_l");

  expect(saveButton()).toBeEnabled();
  expect(cancelButton()).toBeEnabled();
});

test("cancel puts back the saved values", async () => {
  await renderForm();
  const username = screen.getByLabelText("Username");
  await userEvent.clear(username);
  await userEvent.type(username, "grace");
  await userEvent.type(screen.getByLabelText("New password"), "correct horse");

  await userEvent.click(cancelButton());

  expect(username).toHaveValue("ada");
  expect(screen.getByLabelText("New password")).toHaveValue("");
  expect(saveButton()).toBeDisabled();
});

test("one save sends only what changed", async () => {
  changePasswordAction.mockImplementation(async () => ({ notice: "Password updated." }));
  await renderForm();
  const username = screen.getByLabelText("Username");
  await userEvent.clear(username);
  await userEvent.type(username, "Grace");
  await userEvent.type(screen.getByLabelText("New password"), "correct horse");
  await userEvent.type(screen.getByLabelText("Confirm new password"), "correct horse");

  await userEvent.click(saveButton());

  expect(await screen.findByText("Password updated.")).toBeInTheDocument();
  expect(screen.getByText("Username saved.")).toBeInTheDocument();
  expect(sentUsernames).toEqual([{ username: "grace" }]);
  expect(changePasswordAction).toHaveBeenCalledWith({ password: "correct horse", confirmPassword: "correct horse" });
  expect(changeEmailAction).not.toHaveBeenCalled();
  expect(screen.getByLabelText("New password")).toHaveValue("");
  expect(saveButton()).toBeDisabled();
});

test("a new email asks for confirmation and keeps the current one", async () => {
  changeEmailAction.mockImplementation(async () => ({ notice: "Check grace@example.com for a link to confirm the change." }));
  await renderForm();
  const email = screen.getByLabelText("Email");
  await userEvent.clear(email);
  await userEvent.type(email, "grace@example.com");

  await userEvent.click(saveButton());

  expect(await screen.findByText("Check grace@example.com for a link to confirm the change.")).toBeInTheDocument();
  expect(changeEmailAction).toHaveBeenCalledWith({ email: "grace@example.com" });
  expect(email).toHaveValue("ada@example.com");
  expect(sentUsernames).toEqual([]);
});

test("shows each failure on its own field and keeps the rest saved", async () => {
  server.use(
    http.put(`${API_URL}/profile/username`, () =>
      HttpResponse.json({ detail: "That username is taken." }, { status: 409 }),
    ),
  );
  changePasswordAction.mockImplementation(async () => ({ notice: "Password updated." }));
  await renderForm();
  const username = screen.getByLabelText("Username");
  await userEvent.clear(username);
  await userEvent.type(username, "grace");
  await userEvent.type(screen.getByLabelText("New password"), "correct horse");
  await userEvent.type(screen.getByLabelText("Confirm new password"), "correct horse");

  await userEvent.click(saveButton());

  expect(await screen.findByText("That username is taken.")).toBeInTheDocument();
  expect(screen.getByText("Password updated.")).toBeInTheDocument();
  expect(username).toHaveValue("grace");
  expect(screen.getByLabelText("New password")).toHaveValue("");
});

test("checks the fields before sending anything", async () => {
  await renderForm();
  const username = screen.getByLabelText("Username");
  await userEvent.clear(username);
  await userEvent.type(username, "no spaces");
  await userEvent.type(screen.getByLabelText("New password"), "correct horse");
  await userEvent.type(screen.getByLabelText("Confirm new password"), "correct horsf");

  await userEvent.click(saveButton());

  expect(await screen.findByText("Use 3 to 24 letters, numbers or underscores.")).toBeInTheDocument();
  expect(screen.getByText("Passwords don’t match.")).toBeInTheDocument();
  expect(sentUsernames).toEqual([]);
  expect(changePasswordAction).not.toHaveBeenCalled();
});
