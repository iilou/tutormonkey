import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { PaperCover } from "../paper-cover";

const coverUrl = "https://files.test/covers/doc-1.webp";

test("a cover image replaces the file type placeholder", () => {
  const { container } = render(<PaperCover name="Dive into Deep Learning.pdf" fileType="pdf" imageUrl={coverUrl} />);

  expect(container.querySelector("img")).toHaveAttribute("src", coverUrl);
  expect(screen.queryByText("pdf")).not.toBeInTheDocument();
  expect(screen.getByTitle("Dive into Deep Learning.pdf")).toBeInTheDocument();
});

test("a cover image that fails to load falls back to the file type placeholder", () => {
  const { container } = render(<PaperCover name="Dive into Deep Learning.pdf" fileType="pdf" imageUrl={coverUrl} />);

  fireEvent.error(container.querySelector("img")!);

  expect(container.querySelector("img")).not.toBeInTheDocument();
  expect(screen.getByText("pdf")).toBeInTheDocument();
  expect(screen.getByTitle("Dive into Deep Learning.pdf")).toBeInTheDocument();
});

test("documents without a cover image show their file type", () => {
  const { container } = render(<PaperCover name="notes.pptx" fileType="slides" imageUrl={null} />);

  expect(container.querySelector("img")).not.toBeInTheDocument();
  expect(screen.getByText("slides")).toBeInTheDocument();
  expect(screen.queryByText(/notes/)).not.toBeInTheDocument();
});
