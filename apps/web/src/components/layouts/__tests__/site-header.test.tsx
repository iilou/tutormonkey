import { render, screen } from "@testing-library/react";

import { SiteHeader } from "../site-header";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

test("shows the theme toggle when there are no header actions", () => {
  render(<SiteHeader />);

  expect(screen.getByRole("button", { name: /Switch to/ })).toBeInTheDocument();
});

test("header actions take the place of the theme toggle", () => {
  render(<SiteHeader actions={<button type="button">Profile, ada</button>} />);

  expect(screen.getByRole("button", { name: "Profile, ada" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Switch to/ })).not.toBeInTheDocument();
});

test("the pill nav lists the requested sections", () => {
  render(<SiteHeader links={["library", "courses"]} />);

  const nav = screen.getByRole("navigation", { name: "Main" });
  expect(nav).toHaveTextContent("LibraryCourses");
  expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute("href", "/courses");
});

test("the header shows the wordmark home link", () => {
  render(<SiteHeader />);

  expect(screen.getByRole("link", { name: "TutorMonkey home" })).toHaveAttribute("href", "/");
});
