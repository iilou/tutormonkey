import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithQueryClient as render } from "@/testing/test-utils";

import { resetPasswordWithCode, sendResetCode } from "../../password-actions";
import { ForgotPasswordForm } from "../forgot-password-form";

vi.mock("../../password-actions", () => ({ sendResetCode: vi.fn(), resetPasswordWithCode: vi.fn() }));

const sendCode = vi.mocked(sendResetCode);
const resetWithCode = vi.mocked(resetPasswordWithCode);
const CODE_SENT = { notice: "If an account uses that email, a 6-digit code is on its way.", codeSent: true };

beforeEach(() => {
  sendCode.mockReset();
  resetWithCode.mockReset();
});

async function requestCode() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email"), "ada@example.com");
  await user.click(screen.getByRole("button", { name: "Send code" }));
  return user;
}

test("sending a code moves on to the code form", async () => {
  sendCode.mockResolvedValue(CODE_SENT);
  render(<ForgotPasswordForm />);

  await requestCode();

  expect(sendCode).toHaveBeenCalledWith({ email: "ada@example.com" });
  expect(await screen.findByText(CODE_SENT.notice)).toBeInTheDocument();
  expect(screen.getByLabelText("Code")).toBeInTheDocument();
});

test("the code form sends the email, code and new password", async () => {
  sendCode.mockResolvedValue(CODE_SENT);
  resetWithCode.mockResolvedValue({});
  render(<ForgotPasswordForm />);
  const user = await requestCode();

  await user.type(await screen.findByLabelText("Code"), "123456");
  await user.type(screen.getByLabelText("New password"), "correct horse");
  await user.type(screen.getByLabelText("Confirm new password"), "correct horse");
  await user.click(screen.getByRole("button", { name: "Save password" }));

  expect(resetWithCode).toHaveBeenCalledWith({
    email: "ada@example.com",
    code: "123456",
    password: "correct horse",
    confirmPassword: "correct horse",
  });
});

test("a code that isn't six digits is caught before sending", async () => {
  sendCode.mockResolvedValue(CODE_SENT);
  render(<ForgotPasswordForm />);
  const user = await requestCode();

  await user.type(await screen.findByLabelText("Code"), "12a");
  await user.type(screen.getByLabelText("New password"), "correct horse");
  await user.type(screen.getByLabelText("Confirm new password"), "correct horse");
  await user.click(screen.getByRole("button", { name: "Save password" }));

  expect(await screen.findByText("Enter the 6-digit code from the email.")).toBeInTheDocument();
  expect(resetWithCode).not.toHaveBeenCalled();
});

test("a wrong code shows the server's message", async () => {
  sendCode.mockResolvedValue(CODE_SENT);
  resetWithCode.mockResolvedValue({ error: "That code is wrong or has expired. Request a new one." });
  render(<ForgotPasswordForm />);
  const user = await requestCode();

  await user.type(await screen.findByLabelText("Code"), "123456");
  await user.type(screen.getByLabelText("New password"), "correct horse");
  await user.type(screen.getByLabelText("Confirm new password"), "correct horse");
  await user.click(screen.getByRole("button", { name: "Save password" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That code is wrong or has expired.");
});
