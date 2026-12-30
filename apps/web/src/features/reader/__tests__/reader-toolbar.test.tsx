import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";

import { ReaderToolbar } from "../components/reader-toolbar";

test.each([
  [true, true],
  [false, false],
])("with find open %s, the find button is highlighted %s", (searchOpen, isHighlighted) => {
  render(
    <ReaderToolbar
      isOpen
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

function renderToolbar() {
  const goToPage = vi.fn();
  render(
    <ReaderToolbar
      isOpen
      unit="page"
      page={2}
      numPages={30}
      goToPage={goToPage}
      zoom={100}
      setZoom={vi.fn()}
      searchOpen={false}
      toggleSearch={vi.fn()}
      searchToggle={createRef()}
    />,
  );
  return { goToPage, field: screen.getByLabelText("Page") };
}

test.each([
  ["Enter", () => userEvent.keyboard("{Enter}")],
  ["leaving the field", () => userEvent.click(document.body)],
])("%s goes to the typed page", async (_name, finish) => {
  const { goToPage, field } = renderToolbar();

  await userEvent.clear(field);
  await userEvent.type(field, "12");
  await finish();

  expect(goToPage).toHaveBeenCalledExactlyOnceWith(12);
});

test.each(["31", "0", "{Backspace}"])("typing %s restores the current page", async (typed) => {
  const { goToPage, field } = renderToolbar();

  await userEvent.clear(field);
  await userEvent.type(field, `${typed}{Enter}`);

  expect(goToPage).not.toHaveBeenCalled();
  expect(field).toHaveValue(2);
});
