import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as renderPlain, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";

import { signInWithPassword } from "../../password-actions";
import { SignInCard } from "../sign-in-card";

vi.mock("../../email-actions", () => ({ confirmEmail: vi.fn(), resendConfirmationCode: vi.fn() }));
vi.mock("../../password-actions", () => ({ signInWithPassword: vi.fn() }));

const signIn = vi.mocked(signInWithPassword);
let queryClient: QueryClient;

beforeEach(() => {
  signIn.mockReset();
  queryClient = new QueryClient();
});

function render(ui: ReactElement) {
  return renderPlain(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

test("forgets the previous account's cached data before signing in", async () => {
  queryClient.setQueryData(["documents"], [{ id: "previous-account-document" }]);
  signIn.mockImplementation(async () => {
    expect(queryClient.getQueryData(["documents"])).toBeUndefined();
    return {};
  });
  render(<SignInCard errorMessage={undefined} />);

  await submit("ada_l", "correct horse");

  expect(signIn).toHaveBeenCalled();
  expect(queryClient.getQueryData(["documents"])).toBeUndefined();
});

test("links to password reset beside the password field", () => {
  render(<SignInCard errorMessage={undefined} />);

  expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
});

async function submit(identifier: string, password: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Username or email"), identifier);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

test("sends a username as typed", async () => {
  signIn.mockResolvedValue({});
  render(<SignInCard errorMessage={undefined} />);

  await submit("ada_l", "correct horse");

  expect(signIn).toHaveBeenCalledWith({ identifier: "ada_l", password: "correct horse" });
});

test("sends an email as typed", async () => {
  signIn.mockResolvedValue({});
  render(<SignInCard errorMessage={undefined} />);

  await submit("ada@example.com", "correct horse");

  expect(signIn).toHaveBeenCalledWith({ identifier: "ada@example.com", password: "correct horse" });
});

test("shows the server error", async () => {
  signIn.mockResolvedValue({ error: "Wrong username, email or password." });
  render(<SignInCard errorMessage={undefined} />);

  await submit("ada_l", "wrong password");

  expect(await screen.findByRole("alert")).toHaveTextContent("Wrong username, email or password.");
});

test("asks for both fields before calling the server", async () => {
  render(<SignInCard errorMessage={undefined} />);

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(await screen.findByText("Enter your username or email.")).toBeInTheDocument();
  expect(screen.getByText("Enter your password.")).toBeInTheDocument();
  expect(signIn).not.toHaveBeenCalled();
});

test("a dropped connection is explained in the form and keeps what was typed", async () => {
  signIn.mockRejectedValue(new TypeError("Failed to fetch"));
  render(<SignInCard errorMessage={undefined} />);

  await submit("ada_l", "correct horse");

  expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server.");
  expect(screen.getByLabelText("Username or email")).toHaveValue("ada_l");
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeEnabled();
});
