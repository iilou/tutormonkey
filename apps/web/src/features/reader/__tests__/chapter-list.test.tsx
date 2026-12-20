import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { DocumentSection } from "@/types/api";

import { ChapterList } from "../components/chapter-list";

function section(
  id: string,
  level: number,
  start: number,
  end: number,
  children: DocumentSection[] = [],
): DocumentSection {
  return { id, title: id, level, start_page: start, end_page: end, children };
}

const SECTIONS = [
  section("Vectors", 1, 3, 9, [section("Dot product", 2, 4, 6, [section("Angles", 3, 5, 6)]), section("Cross", 2, 7, 9)]),
  section("Matrices", 1, 12, 20),
];

function renderList(currentPage: number, onSelect = vi.fn()) {
  const view = render(<ChapterList sections={SECTIONS} currentPage={currentPage} onSelect={onSelect} />);
  return { ...view, onSelect };
}

function row(title: string) {
  return screen.queryByRole("button", { name: new RegExp(`^${title}, page \\d+$`) });
}

test("shows level one expanded and deeper levels collapsed", async () => {
  renderList(1);

  expect(row("Vectors")).toBeInTheDocument();
  expect(row("Dot product")).toBeInTheDocument();
  expect(row("Angles")).not.toBeInTheDocument();

  const toggle = screen.getByRole("button", { name: "Expand Dot product" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);

  expect(row("Angles")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Collapse Dot product" })).toHaveAttribute("aria-expanded", "true");
});

test("clicking a heading selects its start page", async () => {
  const { onSelect } = renderList(1);

  await userEvent.click(row("Matrices")!);

  expect(onSelect).toHaveBeenCalledWith(12);
});

test("highlights the current section", () => {
  renderList(13);

  expect(row("Matrices")).toHaveAttribute("aria-current", "true");
  expect(row("Vectors")).not.toHaveAttribute("aria-current");
});

test("expands collapsed ancestors when the current section changes", () => {
  const { rerender, onSelect } = renderList(1);
  const focused = document.activeElement;

  rerender(<ChapterList sections={SECTIONS} currentPage={5} onSelect={onSelect} />);

  expect(row("Angles")).toHaveAttribute("aria-current", "true");
  expect(document.activeElement).toBe(focused);
});

test("keeps a section collapsed by hand until the current section moves into it", async () => {
  const { rerender, onSelect } = renderList(5);
  await userEvent.click(screen.getByRole("button", { name: "Collapse Dot product" }));
  expect(row("Angles")).not.toBeInTheDocument();

  rerender(<ChapterList sections={SECTIONS} currentPage={6} onSelect={onSelect} />);
  expect(row("Angles")).not.toBeInTheDocument();

  rerender(<ChapterList sections={SECTIONS} currentPage={7} onSelect={onSelect} />);
  rerender(<ChapterList sections={SECTIONS} currentPage={5} onSelect={onSelect} />);
  expect(row("Angles")).toHaveAttribute("aria-current", "true");
});

test("shows no highlight in the front matter", () => {
  renderList(1);

  expect(screen.queryAllByRole("button").filter((button) => button.hasAttribute("aria-current"))).toEqual([]);
});
