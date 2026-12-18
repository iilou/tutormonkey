import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { ThemeProvider } from "@/components/layouts/theme-provider";
import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Profile } from "@/types/api";

import { ProfileMenu } from "../components/profile-menu";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  push.mockClear();
  const mediaQuery = { matches: false, addListener: () => {}, removeListener: () => {} };
  vi.stubGlobal("matchMedia", () => mediaQuery);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function serveProfile(profile: Profile) {
  server.use(http.get(`${API_URL}/profile`, () => HttpResponse.json(profile)));
}

function renderMenu(signOutAction = vi.fn(async () => {})) {
  const view = renderWithQueryClient(
    <ThemeProvider>
      <ProfileMenu signOutAction={signOutAction} />
    </ThemeProvider>,
  );
  return { ...view, signOutAction };
}

async function openMenu(name = "Profile, ada") {
  const trigger = await screen.findByRole("button", { name });
  await userEvent.click(trigger);
  return trigger;
}

test("shows the username and avatar in one menu button", async () => {
  serveProfile({ username: "ada", avatar_url: "https://download.test/avatar" });

  const { container } = renderMenu();

  const trigger = await screen.findByRole("button", { name: "Profile, ada" });
  expect(trigger).toHaveAttribute("aria-haspopup", "menu");
  expect(trigger).toHaveTextContent("ada");
  expect(container.querySelector("img")).toHaveAttribute("src", "https://download.test/avatar");
});

test("falls back to Profile without a username", async () => {
  serveProfile({ username: null, avatar_url: null });

  renderMenu();

  const trigger = await screen.findByRole("button", { name: "Profile" });
  expect(trigger).toHaveTextContent("Profile");
});

test("opens with view profile, theme and sign out", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  renderMenu();

  await openMenu();

  expect(screen.getByRole("menuitem", { name: "View profile" })).toHaveFocus();
  expect(screen.getByRole("menuitemradio", { name: "Light theme" })).toHaveAttribute("aria-checked", "false");
  expect(screen.getByRole("menuitemradio", { name: "Dark theme" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
});

test("view profile goes to the profile page and closes the menu", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  renderMenu();
  const trigger = await openMenu();

  await userEvent.click(screen.getByRole("menuitem", { name: "View profile" }));

  expect(push).toHaveBeenCalledWith("/profile");
  expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test("choosing a theme switches it and keeps the menu open", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  renderMenu();
  await openMenu();

  await userEvent.click(screen.getByRole("menuitemradio", { name: "Light theme" }));

  expect(screen.getByRole("menuitemradio", { name: "Light theme" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByRole("menuitemradio", { name: "Dark theme" })).toHaveAttribute("aria-checked", "false");
  expect(document.documentElement).toHaveClass("light");
  expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
});

test("arrow keys move through every item, theme options included", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  renderMenu();
  await openMenu();

  await userEvent.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitemradio", { name: "Light theme" })).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
});

test("sign out runs the sign-out action", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  const { signOutAction } = renderMenu();
  await openMenu();

  await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

  expect(signOutAction).toHaveBeenCalledOnce();
  expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
});

test("shows the credit row between view profile and theme, with dividers below view profile and theme", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  renderWithQueryClient(
    <ThemeProvider>
      <ProfileMenu signOutAction={vi.fn(async () => {})} creditRow={<div role="group" aria-label="Credit" />} />
    </ThemeProvider>,
  );

  await openMenu();

  const viewProfile = screen.getByRole("menuitem", { name: "View profile" });
  const creditRow = screen.getByRole("group", { name: "Credit" });
  const theme = screen.getByRole("group", { name: "Theme" });
  const signOut = screen.getByRole("menuitem", { name: "Sign out" });
  const [firstDivider, secondDivider] = screen.getAllByRole("separator");
  expect(viewProfile.nextElementSibling).toBe(firstDivider);
  expect(firstDivider.nextElementSibling).toBe(creditRow);
  expect(creditRow.nextElementSibling).toBe(theme);
  expect(theme.nextElementSibling).toBe(secondDivider);
  expect(secondDivider.nextElementSibling).toBe(signOut);
});
