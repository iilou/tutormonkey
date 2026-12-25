import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithQueryClient as render } from "@/testing/test-utils";

import { confirmEmail, resendConfirmationCode } from "../../email-actions";
import { signInWithPassword, signUpWithPassword } from "../../password-actions";
import { SignInCard } from "../sign-in-card";
import { SignUpCard } from "../sign-up-card";

vi.mock("../../password-actions", () => ({ signInWithPassword: vi.fn(), signUpWithPassword: vi.fn() }));
vi.mock("../../email-actions", () => ({ confirmEmail: vi.fn(), resendConfirmationCode: vi.fn() }));

const NOTICE = "Confirm your email first. The code is in your inbox.";
const WRONG_CODE = "That code is wrong or has expired. Request a new one.";
const confirm = vi.mocked(confirmEmail);
const resend = vi.mocked(resendConfirmationCode);

beforeEach(() => {
  confirm.mockReset();
  resend.mockReset();
  vi.mocked(signInWithPassword).mockResolvedValue({ notice: NOTICE, emailToConfirm: "ada@example.com" });
  vi.mocked(signUpWithPassword).mockResolvedValue({ emailToConfirm: "ada@example.com" });
});

async function signInUnconfirmed() {
  const user = userEvent.setup();
  render(<SignInCard errorMessage={undefined} />);
  await user.type(screen.getByLabelText("Username or email"), "ada_l");
  await user.type(screen.getByLabelText("Password"), "correct horse");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { name: "Confirm your email" });
  return user;
}

test("a new account moves on to the code screen", async () => {
  const user = userEvent.setup();
  render(<SignUpCard />);
  await user.type(screen.getByLabelText("Username"), "ada_l");
  await user.type(screen.getByLabelText("Email"), "ada@example.com");
  await user.type(screen.getByLabelText("Password"), "correct horse");
  await user.type(screen.getByLabelText("Confirm password"), "correct horse");
  await user.click(screen.getByRole("button", { name: "Create account" }));

  expect(await screen.findByRole("heading", { name: "Confirm your email" })).toBeInTheDocument();
  expect(screen.getByText("Enter the 6-digit code sent to ada@example.com.")).toBeInTheDocument();
  expect(screen.getByLabelText("Code")).toHaveFocus();
});

test("an unconfirmed sign-in can send its code", async () => {
  confirm.mockResolvedValue({});
  const user = await signInUnconfirmed();
  expect(screen.getByText(NOTICE)).toBeInTheDocument();

  await user.type(screen.getByLabelText("Code"), "123456");
  await user.click(screen.getByRole("button", { name: "Confirm email" }));

  expect(confirm).toHaveBeenCalledWith({ email: "ada@example.com", code: "123456" });
});

test("a code that isn't six digits is caught before sending", async () => {
  const user = await signInUnconfirmed();

  await user.type(screen.getByLabelText("Code"), "12a");
  await user.click(screen.getByRole("button", { name: "Confirm email" }));

  expect(await screen.findByText("Enter the 6-digit code from the email.")).toBeInTheDocument();
  expect(confirm).not.toHaveBeenCalled();
});

test("asking for a new code replaces the wrong-code message", async () => {
  confirm.mockResolvedValue({ error: WRONG_CODE });
  resend.mockResolvedValue({ notice: "A new code is on its way." });
  const user = await signInUnconfirmed();
  await user.type(screen.getByLabelText("Code"), "123456");
  await user.click(screen.getByRole("button", { name: "Confirm email" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(WRONG_CODE);

  await user.click(screen.getByRole("button", { name: "Send a new code" }));

  expect(await screen.findByText("A new code is on its way.")).toBeInTheDocument();
  expect(screen.queryByText(WRONG_CODE)).not.toBeInTheDocument();
  expect(resend).toHaveBeenCalledWith({ email: "ada@example.com" });
});
