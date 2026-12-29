import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { ThemeProvider } from "@/components/layouts/theme-provider";
import { readSavedFile, saveFile } from "@/lib/saved-files";
import { stubCacheStorage } from "@/testing/fake-cache-storage";
import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Profile } from "@/types/api";

import { ProfileMenu } from "../components/profile-menu";

const push = vi.fn();

let pathname = "/library";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => pathname,
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  pathname = "/library";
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

test("marks the button as current only on the profile page", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  const onLibrary = renderMenu();
  expect(await screen.findByRole("button", { name: "Profile, ada" })).not.toHaveAttribute("aria-current");
  onLibrary.unmount();

  pathname = "/profile";
  renderMenu();

  expect(await screen.findByRole("button", { name: "Profile, ada" })).toHaveAttribute("aria-current", "page");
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

test("sign out removes saved files from the device first", async () => {
  stubCacheStorage();
  await saveFile("doc-1", new Uint8Array(4));
  serveProfile({ username: "ada", avatar_url: null });
  let savedAtSignOut: Uint8Array | null = new Uint8Array(4);
  const signOutAction = vi.fn(async () => {
    savedAtSignOut = await readSavedFile("doc-1", 4);
  });
  renderMenu(signOutAction);
  await openMenu();

  await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

  await vi.waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
  expect(savedAtSignOut).toBeNull();
});

test("a failed sign out says so and leaves the menu usable", async () => {
  serveProfile({ username: "ada", avatar_url: null });
  renderMenu(vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
  const trigger = await openMenu();

  await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

  expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument();
  await waitFor(() => expect(trigger).toBeEnabled());
});
