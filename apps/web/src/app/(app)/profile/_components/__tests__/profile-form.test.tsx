import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import { changePassword } from "@/features/auth/account-actions";
import { API_URL } from "@/testing/mocks/handlers";
import { createQueryClient } from "@/lib/react-query";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { ProfileForm } from "../profile-form";

vi.mock("@/features/auth/account-actions", () => ({ changePassword: vi.fn() }));

const changePasswordAction = vi.mocked(changePassword);

let sentUsernames: unknown[] = [];
let queryClient = createQueryClient();

beforeEach(() => {
  changePasswordAction.mockReset();
  sentUsernames = [];
  queryClient = createQueryClient();
  server.use(
    http.get(`${API_URL}/profile`, () => HttpResponse.json({ username: "ada", avatar_url: null })),
    http.put(`${API_URL}/profile/username`, async ({ request }) => {
      const body = (await request.json()) as { username: string };
      sentUsernames.push(body);
      return HttpResponse.json({ username: body.username, avatar_url: null });
    }),
  );
});

async function renderForm(hasPassword = true) {
  render(
    <QueryClientProvider client={queryClient}>
      <ProfileForm account={{ email: "ada@example.com", hasPassword }} />
    </QueryClientProvider>,
  );
  await screen.findByDisplayValue("ada");
}

async function typeNewPassword(current: string, next: string, confirm = next) {
  await userEvent.type(screen.getByLabelText("Current password"), current);
  await userEvent.type(screen.getByLabelText("New password"), next);
  await userEvent.type(screen.getByLabelText("Confirm new password"), confirm);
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

test("the fields can't be used while the profile loads", async () => {
  server.use(http.get(`${API_URL}/profile`, () => delay("infinite")));
  renderWithQueryClient(<ProfileForm account={{ email: "ada@example.com", hasPassword: true }} />);

  expect(screen.getByLabelText("Username")).toBeDisabled();
  expect(screen.getByLabelText("New password")).toBeDisabled();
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
  await typeNewPassword("old horse", "correct horse");

  await userEvent.click(saveButton());

  expect(await screen.findByText("Password updated.")).toBeInTheDocument();
  expect(screen.getByText("Username saved.")).toBeInTheDocument();
  expect(sentUsernames).toEqual([{ username: "grace" }]);
  expect(changePasswordAction).toHaveBeenCalledWith({
    currentPassword: "old horse",
    password: "correct horse",
    confirmPassword: "correct horse",
  });
  expect(screen.getByLabelText("Current password")).toHaveValue("");
  expect(screen.getByLabelText("New password")).toHaveValue("");
  expect(saveButton()).toBeDisabled();
});

test("email is shown but can't be changed", async () => {
  await renderForm();

  const email = screen.getByLabelText("Email");

  expect(email).toHaveValue("ada@example.com");
  expect(email).toHaveAttribute("readonly");
  expect(email).toHaveAccessibleDescription("Your email can’t be changed.");
});

test("google-only accounts have no password section", async () => {
  await renderForm(false);

  expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
});

test("a new password needs the current one", async () => {
  await renderForm();
  await userEvent.type(screen.getByLabelText("New password"), "correct horse");
  await userEvent.type(screen.getByLabelText("Confirm new password"), "correct horse");

  await userEvent.click(saveButton());

  expect(await screen.findByText("Enter your current password.")).toBeInTheDocument();
  expect(changePasswordAction).not.toHaveBeenCalled();
});

test("a wrong current password is shown on that field", async () => {
  changePasswordAction.mockImplementation(async () => ({ currentPasswordError: "Your current password is wrong." }));
  await renderForm();
  await typeNewPassword("wrong horse", "correct horse");

  await userEvent.click(saveButton());

  const message = await screen.findByText("Your current password is wrong.");
  expect(screen.getByLabelText("Current password")).toHaveAttribute("aria-describedby", message.id);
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
  await typeNewPassword("old horse", "correct horse");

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
  await typeNewPassword("old horse", "correct horse", "correct horsf");

  await userEvent.click(saveButton());

  expect(await screen.findByText("Use 3 to 24 letters, numbers or underscores.")).toBeInTheDocument();
  expect(screen.getByText("Passwords don’t match.")).toBeInTheDocument();
  expect(sentUsernames).toEqual([]);
  expect(changePasswordAction).not.toHaveBeenCalled();
});

test("a password save that can't reach the server says so and still confirms the username", async () => {
  changePasswordAction.mockRejectedValue(new TypeError("Failed to fetch"));
  await renderForm();
  await userEvent.type(screen.getByLabelText("Username"), "_l");
  await typeNewPassword("old horse", "correct horse");

  await userEvent.click(saveButton());

  expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument();
  expect(screen.getByText("Username saved.")).toBeInTheDocument();
  expect(screen.getByLabelText("New password")).toHaveValue("correct horse");
});

test("a failed refresh keeps typed edits", async () => {
  await renderForm();
  await userEvent.type(screen.getByLabelText("Username"), "_l");
  let isRefreshed = false;
  server.use(
    http.get(`${API_URL}/profile`, () => {
      isRefreshed = true;
      return HttpResponse.json({}, { status: 500 });
    }),
  );

  await act(() => queryClient.invalidateQueries());

  expect(isRefreshed).toBe(true);
  expect(screen.getByLabelText("Username")).toHaveValue("ada_l");
});
