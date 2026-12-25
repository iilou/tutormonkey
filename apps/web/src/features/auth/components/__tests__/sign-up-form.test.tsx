import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithQueryClient as render } from "@/testing/test-utils";

import { signUpWithPassword } from "../../password-actions";
import { SignUpCard } from "../sign-up-card";

vi.mock("../../email-actions", () => ({ confirmEmail: vi.fn(), resendConfirmationCode: vi.fn() }));
vi.mock("../../password-actions", () => ({ signUpWithPassword: vi.fn() }));

const signUp = vi.mocked(signUpWithPassword);

beforeEach(() => {
  signUp.mockReset();
});

async function fillForm(values: { username?: string; email?: string; password?: string; confirmPassword?: string }) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Username"), values.username ?? "Ada_L");
  await user.type(screen.getByLabelText("Email"), values.email ?? "ada@example.com");
  await user.type(screen.getByLabelText("Password"), values.password ?? "correct horse");
  await user.type(screen.getByLabelText("Confirm password"), values.confirmPassword ?? "correct horse");
  await user.click(screen.getByRole("button", { name: "Create account" }));
}

test("sends lowercase username and the other values to the server", async () => {
  signUp.mockResolvedValue({});
  render(<SignUpCard />);

  await fillForm({});

  expect(signUp).toHaveBeenCalledWith({
    username: "ada_l",
    email: "ada@example.com",
    password: "correct horse",
    confirmPassword: "correct horse",
  });
});

test("stops when the passwords don't match", async () => {
  render(<SignUpCard />);

  await fillForm({ confirmPassword: "something else" });

  expect(await screen.findByText("Passwords don’t match.")).toBeInTheDocument();
  expect(signUp).not.toHaveBeenCalled();
});

test("stops on a username with invalid characters", async () => {
  render(<SignUpCard />);

  await fillForm({ username: "ada lovelace" });

  expect(await screen.findByText("Use 3 to 24 letters, numbers or underscores.")).toBeInTheDocument();
  expect(signUp).not.toHaveBeenCalled();
});

test("stops on a short password", async () => {
  render(<SignUpCard />);

  await fillForm({ password: "short", confirmPassword: "short" });

  expect(await screen.findByText("Use at least 8 characters.")).toBeInTheDocument();
  expect(signUp).not.toHaveBeenCalled();
});

test("shows a taken username next to the field", async () => {
  signUp.mockResolvedValue({ usernameError: "That username is taken." });
  render(<SignUpCard />);

  await fillForm({});

  expect(await screen.findByText("That username is taken.")).toBeInTheDocument();
  expect(screen.getByLabelText("Username")).toHaveAttribute("aria-invalid", "true");
});

test("shows the check-your-inbox notice", async () => {
  signUp.mockResolvedValue({ notice: "Check ada@example.com for a link to confirm your account." });
  render(<SignUpCard />);

  await fillForm({});

  expect(await screen.findByText("Check ada@example.com for a link to confirm your account.")).toBeInTheDocument();
});

test("shows a server error", async () => {
  signUp.mockResolvedValue({ error: "Couldn’t create your account. Try again." });
  render(<SignUpCard />);

  await fillForm({});

  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t create your account. Try again.");
});
