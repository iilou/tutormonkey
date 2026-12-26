import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { PaperCover } from "../paper-cover";

const coverUrl = "https://files.test/covers/doc-1.webp";

test("a cover image replaces the paper title", () => {
  const { container } = render(<PaperCover name="Dive into Deep Learning.pdf" fileType="pdf" imageUrl={coverUrl} />);

  expect(container.querySelector("img")).toHaveAttribute("src", coverUrl);
  expect(screen.queryByText("Dive into Deep Learning")).not.toBeInTheDocument();
  expect(screen.getByTitle("Dive into Deep Learning.pdf")).toBeInTheDocument();
});

test("a cover image that fails to load falls back to the paper title", () => {
  const { container } = render(<PaperCover name="Dive into Deep Learning.pdf" fileType="pdf" imageUrl={coverUrl} />);

  fireEvent.error(container.querySelector("img")!);

  expect(container.querySelector("img")).not.toBeInTheDocument();
  expect(screen.getByText(/Dive into Deep Learning/)).toBeInTheDocument();
});

test("documents without a cover image show the paper title", () => {
  const { container } = render(<PaperCover name="notes.pptx" fileType="slides" imageUrl={null} />);

  expect(container.querySelector("img")).not.toBeInTheDocument();
  expect(screen.getByText(/notes/)).toBeInTheDocument();
});

test("renaming shows the rename field instead of the cover image", () => {
  const { container } = render(
    <PaperCover name="Dive.pdf" fileType="pdf" imageUrl={coverUrl} renameField={<input aria-label="Name" />} />,
  );

  expect(container.querySelector("img")).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Name" })).toBeInTheDocument();
});
