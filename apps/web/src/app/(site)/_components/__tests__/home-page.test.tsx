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

test("choosing a question shows its answer beside the page it cites", async () => {
  await renderHomePage();
  const firstPage = screen.getByRole("group", { name: "Sample lecture, page 12" });
  expect(within(firstPage).getByText(/sodium channels are inactivated/).tagName).toBe("MARK");

  await userEvent.click(screen.getByRole("button", { name: "What does all-or-nothing mean?" }));

  expect(screen.getByRole("button", { name: "What does all-or-nothing mean?" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("group", { name: "Sample lecture, page 9" })).toBeInTheDocument();
  expect(screen.getByText(/either full size or absent/)).toHaveTextContent("p 9");
  expect(screen.queryByRole("group", { name: "Sample lecture, page 12" })).not.toBeInTheDocument();
});

test("the sample quiz marks a wrong answer, then a right one", async () => {
  await renderHomePage();
  await userEvent.click(screen.getByRole("button", { name: "Quiz me on this page" }));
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
