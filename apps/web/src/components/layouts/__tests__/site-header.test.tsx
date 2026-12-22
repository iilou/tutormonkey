import { render, screen, within } from "@testing-library/react";

import { SiteHeader } from "../site-header";

let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

beforeEach(() => {
  pathname = "/";
});

test("shows the theme toggle when there are no header actions", () => {
  render(<SiteHeader />);

  expect(screen.getByRole("button", { name: /Switch to/ })).toBeInTheDocument();
});

test("header actions take the place of the theme toggle", () => {
  render(<SiteHeader actions={<button type="button">Profile, ada</button>} />);

  expect(screen.getByRole("button", { name: "Profile, ada" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Switch to/ })).not.toBeInTheDocument();
});

test("the header shows the wordmark home link", () => {
  render(<SiteHeader />);

  expect(screen.getByRole("link", { name: "TutorMonkey home" })).toHaveAttribute("href", "/");
});

function shownTabs() {
  const nav = screen.getByRole("navigation", { name: "Main" });
  return within(nav).getAllByRole("link").map((link) => link.textContent);
}

test("the home page links to the library and courses", () => {
  render(<SiteHeader />);

  expect(shownTabs()).toEqual(["Library", "Courses"]);
});

test("the profile page adds an active Profile tab", () => {
  pathname = "/profile";
  render(<SiteHeader />);

  expect(shownTabs()).toEqual(["Library", "Courses", "Profile"]);
  expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "page");
});
