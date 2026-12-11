import { render, screen } from "@testing-library/react";
import { createRef } from "react";

import { ReaderToolbar } from "../components/reader-toolbar";

function renderToolbar(unit: "page" | "slide") {
  render(
    <ReaderToolbar
      className=""
      unit={unit}
      page={2}
      numPages={30}
      goToPage={vi.fn()}
      zoom={100}
      setZoom={vi.fn()}
      searchOpen={false}
      toggleSearch={vi.fn()}
      searchToggle={createRef()}
    />,
  );
}

test("says slide for slides", () => {
  renderToolbar("slide");

  expect(screen.getByRole("group", { name: "Slide controls" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Previous slide" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Next slide" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Find in slides" })).toBeInTheDocument();
  expect(screen.getByLabelText("Slide")).toHaveValue(2);
});

test("keeps the PDF wording for pages", () => {
  renderToolbar("page");

  expect(screen.getByRole("group", { name: "PDF controls" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Previous page" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Find in PDF" })).toBeInTheDocument();
});
