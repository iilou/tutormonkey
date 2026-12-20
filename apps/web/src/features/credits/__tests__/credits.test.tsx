import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Credits } from "@/types/api";

import { CreditBar } from "../components/credit-bar";
import { CreditIcon } from "../components/credit-icon";
import { CreditLevelIcon } from "../components/credit-level-icon";
import { CreditPill } from "../components/credit-pill";
import { CreditRow } from "../components/credit-row";
import { CreditsSection } from "../components/credits-section";
import { creditLevel, formatCredit } from "../utils/credit-level";

function serveCredits(credits: Credits) {
  server.use(http.get(`${API_URL}/credits`, () => HttpResponse.json(credits)));
}

test.each([
  [1.4, "good"],
  [1.01, "good"],
  [1, "low"],
  [0.21, "low"],
  [0.2, "out"],
  [0, "out"],
  [-0.05, "out"],
] as const)("a balance of %s is %s", (balance, level) => {
  expect(creditLevel(balance)).toBe(level);
});

test("formats balances as dollars, negative included", () => {
  expect(formatCredit(0.8)).toBe("$0.80");
  expect(formatCredit(-0.05)).toBe("-$0.05");
});

test.each([
  [1.2, "text-success"],
  [0.5, "text-warning"],
  [0.1, "text-danger"],
])("the icon for %s is colored %s", (balance, color) => {
  render(<CreditLevelIcon balance={balance} label="Chat credit" />);

  const icon = screen.getByRole("img", { name: `Chat credit: ${formatCredit(balance)} left` });
  expect(icon).toHaveClass(color);
});

test("the bar fills by share of the cap and is empty below zero", () => {
  const { rerender } = render(<CreditBar label="Chat credit" balance={0.7} cap={1.4} />);

  const meter = screen.getByRole("meter", { name: "Chat credit" });
  expect(meter).toHaveAttribute("aria-valuetext", "$0.70 of $1.40");
  expect(meter.firstElementChild).toHaveStyle({ width: "50%" });
  expect(meter.firstElementChild).toHaveClass("bg-warning");

  rerender(<CreditBar label="Chat credit" balance={-0.1} cap={1.4} />);

  expect(meter).toHaveAttribute("aria-valuenow", "0");
  expect(meter.firstElementChild).toHaveStyle({ width: "0%" });
  expect(meter.firstElementChild).toHaveClass("bg-danger");
});

test("the profile section shows chat and indexing credit", async () => {
  serveCredits({ chat: 0.84, indexing: 1.4, cap: 1.4 });

  renderWithQueryClient(<CreditsSection />);

  const section = screen.getByRole("region", { name: "Credits" });
  expect(await within(section).findByText("$0.84 of $1.40")).toBeInTheDocument();
  expect(within(section).getByRole("meter", { name: "Chat credit" })).toHaveAttribute("data-level", "low");
  expect(within(section).getByRole("meter", { name: "Indexing credit" })).toHaveAttribute("data-level", "good");
  expect(within(section).getByText("Each refills by $0.20 at midnight UTC, up to $1.40.")).toBeInTheDocument();
});

test("the profile section reports a failed load", async () => {
  server.use(http.get(`${API_URL}/credits`, () => HttpResponse.json({ detail: "Profile not found." }, { status: 404 })));

  renderWithQueryClient(<CreditsSection />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Profile not found.");
});

test("the chat credit icon follows the chat balance", async () => {
  serveCredits({ chat: -0.02, indexing: 1.4, cap: 1.4 });

  renderWithQueryClient(<CreditIcon />);

  const icon = await screen.findByRole("img", { name: "Chat credit: -$0.02 left" });
  expect(icon).toHaveAttribute("data-level", "out");
});

test("the icon without a label is decorative", () => {
  const { container } = render(<CreditLevelIcon balance={0.5} />);

  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(container.querySelector("title")).not.toBeInTheDocument();
});

test("the menu row shows only the chat balance and level, right-aligned, and no bar", async () => {
  serveCredits({ chat: 1.2, indexing: 0.1, cap: 1.4 });

  renderWithQueryClient(<CreditRow />);

  const row = await screen.findByRole("group", { name: "Credit" });
  expect(within(row).getByText("Credit")).toBeInTheDocument();
  expect(within(row).getByText("$1.20")).toHaveClass("justify-self-end");
  expect(within(row).queryByText("$0.10")).not.toBeInTheDocument();
  expect(within(row).queryByRole("meter")).not.toBeInTheDocument();
  expect(row.querySelector("svg[data-level]")).toHaveAttribute("data-level", "good");
});

test("the header credit pill shows the chat balance", async () => {
  renderWithQueryClient(<CreditPill />);

  expect(await screen.findByTitle("Chat credit")).toHaveTextContent("$1.40");
});
