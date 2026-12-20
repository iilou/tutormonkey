import { render, screen } from "@testing-library/react";
import { createRef } from "react";

import { ReaderToolbar } from "../components/reader-toolbar";

test.each([
  [true, true],
  [false, false],
])("with find open %s, the find button is highlighted %s", (searchOpen, isHighlighted) => {
  render(
    <ReaderToolbar
      unit="page"
      page={2}
      numPages={30}
      goToPage={vi.fn()}
      zoom={100}
      setZoom={vi.fn()}
      searchOpen={searchOpen}
      toggleSearch={vi.fn()}
      searchToggle={createRef()}
    />,
  );

  const findButton = screen.getByRole("button", { name: "Find in PDF" });
  expect(findButton.classList.contains("bg-active")).toBe(isHighlighted);
});
