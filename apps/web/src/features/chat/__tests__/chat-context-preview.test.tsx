import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ReaderPassage } from "@/types/api";

import { ChatContextPreview } from "../components/chat-context-preview";

const page: ReaderPassage = { kind: "pdf", page: 1, text: "Text of the whole page" };
const selection: ReaderPassage = { kind: "pdf", page: 4, text: "BLEU is computed as" };

function renderPreview({ isPageIncluded = true } = {}) {
  const onRemove = vi.fn();
  const onTogglePage = vi.fn();
  render(
    <ChatContextPreview
      selections={[selection]}
      currentPassage={page}
      isPageIncluded={isPageIncluded}
      onRemove={onRemove}
      onTogglePage={onTogglePage}
    />,
  );
  return { onRemove, onTogglePage };
}

test("shows the page first, then the selections", () => {
  renderPreview();

  const items = screen.getAllByRole("listitem");

  expect(items.map((item) => item.textContent)).toEqual(["Current page", "P4"]);
});

test("does not preview the current page", () => {
  renderPreview();

  expect(screen.queryByRole("button", { name: "Current page" })).not.toBeInTheDocument();
});

test("opens a pill to show its text and closes on Escape", async () => {
  renderPreview();
  const pill = screen.getByRole("button", { name: "P4" });

  await userEvent.click(pill);

  expect(pill).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("region", { name: "P4" })).toHaveTextContent("BLEU is computed as");

  await userEvent.keyboard("{Escape}");

  expect(pill).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("BLEU is computed as")).not.toBeInTheDocument();
  expect(pill).toHaveFocus();
});

test("closes when clicking outside", async () => {
  renderPreview();
  await userEvent.click(screen.getByRole("button", { name: "P4" }));

  await userEvent.click(document.body);

  expect(screen.queryByText("BLEU is computed as")).not.toBeInTheDocument();
});

test("removes a selection", async () => {
  const { onRemove } = renderPreview();

  await userEvent.click(screen.getByRole("button", { name: "Remove selection 1 from Page 4" }));

  expect(onRemove).toHaveBeenCalledWith(selection);
});

test("removes the included page", async () => {
  const { onTogglePage } = renderPreview();

  await userEvent.click(screen.getByRole("button", { name: "Remove current page from context" }));

  expect(onTogglePage).toHaveBeenCalledOnce();
});

test("adds back a removed page", async () => {
  const { onTogglePage } = renderPreview({ isPageIncluded: false });

  await userEvent.click(screen.getByRole("button", { name: "Add current page to context" }));

  expect(onTogglePage).toHaveBeenCalledOnce();
});

test("names the current slide", () => {
  render(
    <ChatContextPreview
      selections={[]}
      currentPassage={{ kind: "slide", slide: 2, text: "Slide text" }}
      isPageIncluded
      onRemove={vi.fn()}
      onTogglePage={vi.fn()}
    />,
  );

  expect(screen.getByRole("listitem")).toHaveTextContent("Current slide");
});
