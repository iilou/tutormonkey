import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "../theme-provider";
import { ThemeToggle } from "../theme-toggle";

beforeEach(() => {
  const mediaQuery = { matches: false, addListener: () => {}, removeListener: () => {} };
  vi.stubGlobal("matchMedia", () => mediaQuery);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("flips between dark and light themes", async () => {
  render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Switch to light theme" }));

  expect(screen.getByRole("button", { name: "Switch to dark theme" })).toBeInTheDocument();
});
