import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import HomePage from "../../page";
import { SignedOutActions } from "../signed-out-actions";

let userId: string | null = null;
let pathname = "/";

vi.mock("@/lib/auth", () => ({ getSignedInUserId: async () => userId }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

beforeEach(() => {
  userId = null;
  pathname = "/";
});

async function renderHomePage() {
  render(await HomePage());
}

test("signed out, the page leads to creating an account or signing in", async () => {
  await renderHomePage();

  expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute("href", "/sign-up");
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
});

test("signed in, the page leads to the library", async () => {
  userId = "user-1";
  await renderHomePage();

  expect(screen.getByRole("link", { name: "Open your library" })).toHaveAttribute("href", "/library");
  expect(screen.queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
});

test("the sample answer cites the page beside it, with the passage marked", async () => {
  await renderHomePage();

  const page = screen.getByRole("group", { name: "Sample lecture, page 12" });
  expect(within(page).getByText(/sodium channels are inactivated/).tagName).toBe("MARK");
  const chat = screen.getByRole("tabpanel", { name: "Chat" });
  expect(within(chat).getByText(/sodium channels are inactivated/)).toHaveTextContent("p 12");
  expect(screen.queryByRole("tabpanel", { name: "Quiz" })).not.toBeInTheDocument();
});

test("the sample quiz marks a wrong answer, then a right one", async () => {
  await renderHomePage();
  await userEvent.click(screen.getByRole("tab", { name: "Quiz" }));
  expect(screen.queryByText("Incorrect")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("radio", { name: /absolute refractory/ }));
  expect(screen.getByText("Incorrect")).toBeInTheDocument();
  expect(screen.getByText(/The right answer is B/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole("radio", { name: /relative refractory/ }));
  expect(screen.getByText("Correct")).toBeInTheDocument();
  expect(screen.queryByText(/The right answer is B/)).not.toBeInTheDocument();
});

test("the header offers sign in on the home page and the theme toggle on the sign-in page", () => {
  const { unmount } = render(<SignedOutActions />);
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  unmount();

  pathname = "/sign-in";
  render(<SignedOutActions />);
  expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Switch to/ })).toBeInTheDocument();
});
