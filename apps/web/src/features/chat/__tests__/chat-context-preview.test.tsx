import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ReaderPassage } from "@/types/api";

import { ChatContextPreview } from "../components/chat-context-preview";

const page: ReaderPassage = { kind: "pdf", page: 1, text: "Text of the whole page" };
const selection: ReaderPassage = { kind: "pdf", page: 4, text: "BLEU is computed as" };

function renderPreview({ isPageIncluded = true, currentPassage = page as ReaderPassage | null } = {}) {
  const onRemove = vi.fn();
  const onTogglePage = vi.fn();
  render(
    <ChatContextPreview
      selections={[selection]}
      currentPassage={currentPassage}
      fileType="pdf"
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

test("previews the current page", async () => {
  renderPreview();

  await userEvent.click(screen.getByRole("button", { name: "Current page" }));

  expect(screen.getByRole("region", { name: "Current page" })).toHaveTextContent("Text of the whole page");
});

test("keeps the page pill while the page text loads", async () => {
  renderPreview({ currentPassage: null });

  await userEvent.click(screen.getByRole("button", { name: "Current page" }));

  expect(screen.getByRole("region", { name: "Current page" })).toHaveTextContent("No text to preview yet.");
});

test("renders the preview as markdown", async () => {
  render(
    <ChatContextPreview
      selections={[{ kind: "pdf", page: 2, text: "A **peak** element" }]}
      currentPassage={null}
      fileType="pdf"
      isPageIncluded
      onRemove={vi.fn()}
      onTogglePage={vi.fn()}
    />,
  );

  await userEvent.click(screen.getByRole("button", { name: "P2" }));

  expect(screen.getByText("peak").tagName).toBe("STRONG");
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
      fileType="slides"
      isPageIncluded
      onRemove={vi.fn()}
      onTogglePage={vi.fn()}
    />,
  );

  expect(screen.getByRole("listitem")).toHaveTextContent("Current slide");
});
