import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import SignUpPage from "@/app/(site)/sign-up/page";
import { renderWithQueryClient as render } from "@/testing/test-utils";

import HomePage from "../../page";

let userId: string | null = null;
const push = vi.fn();

vi.mock("@/lib/auth", () => ({ getSignedInUserId: async () => userId }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), redirect: vi.fn() }));
vi.mock("@/features/auth/email-actions", () => ({ confirmEmail: vi.fn(), resendConfirmationCode: vi.fn() }));
vi.mock("@/features/auth/password-actions", () => ({ signUpWithPassword: vi.fn() }));

beforeEach(() => {
  userId = null;
  push.mockReset();
});

test("signed out, the page offers every way in and no app links", async () => {
  render(await HomePage());

  expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
  expect(screen.getByText("or")).toBeInTheDocument();
  expect(screen.getByLabelText("Email")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  expect(screen.queryByRole("link", { name: "Library" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Courses" })).not.toBeInTheDocument();
});

test("signed out on a narrow screen, one link leads to sign-up in place of the form", async () => {
  render(await HomePage());

  const link = screen.getByRole("link", { name: "Create account" });
  expect(link).toHaveAttribute("href", "/sign-up");
  expect(link).toHaveClass("min-[861px]:hidden");
  expect(screen.getByLabelText("Email").closest("[class*='max-[861px]:hidden']")).toContainElement(
    screen.getByRole("button", { name: "Continue with Google" }),
  );
});

test("signed in, the page only leads to the library", async () => {
  userId = "user-1";
  render(await HomePage());

  expect(screen.getByRole("link", { name: "Open your library" })).toHaveAttribute("href", "/library");
  expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
});

test("an email typed on the home page is filled in on the sign-up page, once", async () => {
  const home = render(await HomePage());
  await userEvent.type(screen.getByLabelText("Email"), "ada@example.com{Enter}");
  expect(push.mock.calls).toEqual([["/sign-up"]]);
  home.unmount();

  const signUp = render(await SignUpPage());
  expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
  signUp.unmount();

  render(await SignUpPage());
  expect(screen.getByLabelText("Email")).toHaveValue("");
});

test.each(["", "ada@"])("the email “%s” shows an error and stays on the page", async (email) => {
  render(await HomePage());

  await userEvent.type(screen.getByLabelText("Email"), `${email}{Enter}`);

  expect(await screen.findByText("Enter a valid email.")).toBeInTheDocument();
  expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Enter a valid email.");
  expect(push).not.toHaveBeenCalled();
});

test("the scene is one picture to a screen reader", async () => {
  render(await HomePage());

  expect(screen.getAllByRole("img")).toEqual([
    screen.getByRole("img", { name: "A lecture page with a chat about it" }),
  ]);
});
