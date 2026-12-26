import { http, HttpResponse } from "msw";
import { redirect } from "next/navigation";

import { server } from "@/testing/mocks/server";

import { changePassword } from "../account-actions";
import { createProfile, isEmailTaken, isUsernameTaken } from "../accounts";
import { confirmEmail, resendConfirmationCode } from "../email-actions";
import { resetPasswordWithCode, signInWithPassword, signUpWithPassword } from "../password-actions";

const AUTH_URL = "http://auth.test/auth";
const PASSWORD = "correct horse";
const EMAIL_TAKEN = "An account with that email already exists. Sign in or reset your password.";
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireSignedIn: async () => "user-1" }));
vi.mock("../accounts", () => ({
  findEmail: async () => "ada@example.com",
  isUsernameTaken: vi.fn(),
  isEmailTaken: vi.fn(),
  createProfile: vi.fn(),
}));
vi.mock("@/lib/neon-auth", async () => {
  const { createAuthServer } = await import("@neon/auth/server");
  const context = {
    getCookies: () => "",
    setCookie: () => {},
    getHeader: () => null,
    getOrigin: () => "http://localhost:3000",
    getFramework: () => "nextjs",
  };
  return {
    neonAuth: createAuthServer({
      baseUrl: "http://auth.test/auth",
      cookieSecret: "a-test-secret-of-32-characters-or-more",
      context: () => context,
    }),
  };
});

beforeEach(() => {
  vi.mocked(createProfile).mockReset();
  vi.mocked(redirect).mockReset();
  vi.mocked(isUsernameTaken).mockResolvedValue(false);
  vi.mocked(isEmailTaken).mockResolvedValue(false);
});

function authFails(path: string, status: number, body: { code?: string; message: string }) {
  server.use(http.post(`${AUTH_URL}/${path}`, () => HttpResponse.json(body, { status })));
}

function signIn() {
  return signInWithPassword({ identifier: "ada_l", password: PASSWORD });
}

function signUp() {
  return signUpWithPassword({
    username: "ada_l",
    email: "ada@example.com",
    password: PASSWORD,
    confirmPassword: PASSWORD,
  });
}

function resetPassword() {
  return resetPasswordWithCode({
    email: "ada@example.com",
    code: "123456",
    password: PASSWORD,
    confirmPassword: PASSWORD,
  });
}

function updatePassword() {
  return changePassword({ currentPassword: "old horse", password: PASSWORD, confirmPassword: PASSWORD });
}

test.each([
  [401, "INVALID_EMAIL_OR_PASSWORD", "Wrong username, email or password."],
  [429, undefined, TOO_MANY],
  [500, undefined, "Sign-in is unavailable right now. Try again."],
])("sign-in answers %i %s with a clear message", async (status, code, error) => {
  authFails("sign-in/email", status, { code, message: "Raw message" });

  expect(await signIn()).toEqual({ error });
});

test.each([
  [422, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", "User already exists. Use another email.", EMAIL_TAKEN],
  [422, "USER_ALREADY_EXISTS", "User already exists.", EMAIL_TAKEN],
  [400, "PASSWORD_TOO_SHORT", "Password too short", "Use 8 to 72 characters."],
  [400, "PASSWORD_TOO_LONG", "Password too long", "Use 8 to 72 characters."],
  [400, "VALIDATION_ERROR", "Invalid body", "Couldn’t create your account. Try again."],
  [422, "FAILED_TO_CREATE_USER", "Failed to create user", "Couldn’t create your account. Try again."],
  [429, undefined, "Too many requests. Please try again later.", TOO_MANY],
])("sign-up answers %i %s with a clear message", async (status, code, message, error) => {
  authFails("sign-up/email", status, { code, message });

  expect(await signUp()).toEqual({ error });
  expect(createProfile).not.toHaveBeenCalled();
});

test("sign-up reports an existing email that the auth server would hide", async () => {
  vi.mocked(isEmailTaken).mockResolvedValue(true);

  expect(await signUp()).toEqual({ error: EMAIL_TAKEN });
  expect(createProfile).not.toHaveBeenCalled();
});

test.each([
  [400, "INVALID_OTP", "Invalid OTP", "That code is wrong or has expired. Request a new one."],
  [400, "OTP_EXPIRED", "OTP expired", "That code is wrong or has expired. Request a new one."],
  [403, "TOO_MANY_ATTEMPTS", "Too many attempts", TOO_MANY],
  [429, undefined, "Too many requests. Please try again later.", TOO_MANY],
  [500, undefined, "Server error", "Couldn’t update your password. Try again."],
])("password reset answers %i %s with a clear message", async (status, code, message, error) => {
  authFails("email-otp/reset-password", status, { code, message });

  expect(await resetPassword()).toEqual({ error });
});

test("a wrong current password is reported on its own field", async () => {
  authFails("change-password", 400, { code: "INVALID_PASSWORD", message: "Invalid password" });

  expect(await updatePassword()).toEqual({ currentPasswordError: "Your current password is wrong." });
});

test("changing the password of a Google account explains why it can't", async () => {
  authFails("change-password", 400, { code: "CREDENTIAL_ACCOUNT_NOT_FOUND", message: "Credential account not found" });

  expect(await updatePassword()).toEqual({
    error: "This account signs in with Google, so it has no password to change.",
  });
});

test("an unconfirmed sign-in asks for the emailed code", async () => {
  authFails("sign-in/email", 403, { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" });

  expect(await signIn()).toEqual({
    notice: "Confirm your email first. The code is in your inbox.",
    emailToConfirm: "ada@example.com",
  });
});

test.each([
  [null, { emailToConfirm: "ada@example.com" }, 0],
  ["session-token", undefined, 1],
])("sign-up with session token %s saves the profile and picks the next step", async (token, result, redirects) => {
  server.use(http.post(`${AUTH_URL}/sign-up/email`, () => HttpResponse.json({ token, user: { id: "user-1" } })));

  expect(await signUp()).toEqual(result);
  expect(createProfile).toHaveBeenCalledWith("user-1", "ada_l");
  expect(redirect).toHaveBeenCalledTimes(redirects);
});

test.each([
  [400, "INVALID_OTP", "Invalid OTP", "That code is wrong or has expired. Request a new one."],
  [403, "TOO_MANY_ATTEMPTS", "Too many attempts", TOO_MANY],
  [500, undefined, "Server error", "Couldn’t confirm your email. Try again."],
])("confirming an email answers %i %s with a clear message", async (status, code, message, error) => {
  authFails("email-otp/verify-email", status, { code, message });

  expect(await confirmEmail({ email: "ada@example.com", code: "123456" })).toEqual({ error });
  expect(redirect).not.toHaveBeenCalled();
});

test.each([
  ["session-token", "/library"],
  [null, "/sign-in"],
])("a confirmed email with session token %s goes to %s", async (token, href) => {
  server.use(http.post(`${AUTH_URL}/email-otp/verify-email`, () => HttpResponse.json({ status: true, token })));

  await confirmEmail({ email: "ada@example.com", code: "123456" });

  expect(vi.mocked(redirect).mock.calls[0]).toEqual([href]);
});

test.each([
  [200, { notice: "A new code is on its way." }],
  [429, { error: TOO_MANY }],
  [500, { error: "Couldn’t send a new code. Try again." }],
])("asking for a new code answers %i with a clear message", async (status, result) => {
  authFails("email-otp/send-verification-otp", status, { message: "Raw message" });

  expect(await resendConfirmationCode({ email: "ada@example.com" })).toEqual(result);
});
