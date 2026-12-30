import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";

import { renderWithQueryClient } from "@/testing/test-utils";

import { ReaderControls } from "../components/reader-controls";
import { DocumentIdContext } from "../hooks/use-document-id";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterAll(() => vi.unstubAllGlobals());

afterEach(() => window.getSelection()?.removeAllRanges());

const goToPage = vi.fn();
const onCapture = vi.fn(() => undefined);

function Reader() {
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  return (
    <div ref={root}>
      <div role="region" aria-label="Pages" tabIndex={0} data-reader-scroll>
        <div ref={content}>
          <p data-page={7}>Page text</p>
        </div>
      </div>
      <ReaderControls
        unit="page"
        page={7}
        numPages={10}
        spot={{ current: { page: 7, offset: 0 } }}
        goToPage={goToPage}
        zoom={100}
        setZoom={() => {}}
        content={content}
        keyTarget={root}
        onCapture={onCapture}
        onHeightChange={() => {}}
        renderSearch={(inputRef) => <input ref={inputRef} aria-label="Find text" />}
      />
    </div>
  );
}

function renderReader() {
  renderWithQueryClient(
    <DocumentIdContext value="doc-1">
      <Reader />
    </DocumentIdContext>,
  );
}

const bar = () => screen.queryByRole("group", { name: "PDF controls" });
const openBar = () => userEvent.click(screen.getByRole("button", { name: "Open page controls" }));

function scrollByHand() {
  const pages = screen.getByRole("region", { name: "Pages" });
  fireEvent.wheel(pages);
  pages.scrollTop = 300;
  fireEvent.scroll(pages);
}

function selectPageText() {
  const range = document.createRange();
  range.selectNodeContents(screen.getByText("Page text"));
  act(() => {
    window.getSelection()?.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

test("the controls start closed, with the bookmark in reach", async () => {
  renderReader();

  expect(bar()).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Bookmark this page" })).toBeInTheDocument();
});

test("one button opens and closes the controls", async () => {
  renderReader();

  await openBar();
  expect(bar()).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Close page controls" }));
  expect(bar()).not.toBeInTheDocument();
});

test("scrolling and clicking the page leave the controls open", async () => {
  renderReader();
  await openBar();

  scrollByHand();
  await userEvent.click(screen.getByText("Page text"));

  expect(bar()).toBeInTheDocument();
});

test("Escape closes find first, then the controls", async () => {
  renderReader();
  fireEvent.keyDown(screen.getByRole("region", { name: "Pages" }), { key: "f" });
  expect(screen.getByLabelText("Find text")).toHaveFocus();

  await userEvent.keyboard("{Escape}");
  expect(screen.getByLabelText("Find text")).not.toBeVisible();
  expect(screen.getByRole("button", { name: "Find in PDF" })).toHaveFocus();

  await userEvent.keyboard("{Escape}");
  expect(bar()).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open page controls" })).toHaveFocus();
});

test("Escape on the page closes the controls and keeps its focus", async () => {
  renderReader();
  await openBar();
  const pages = screen.getByRole("region", { name: "Pages" });
  pages.focus();

  await userEvent.keyboard("{Escape}");

  expect(bar()).not.toBeInTheDocument();
  expect(pages).toHaveFocus();
});

test("Escape while typing a page number doesn't go there", async () => {
  renderReader();
  await openBar();
  await userEvent.type(screen.getByLabelText("Page"), "3");

  await userEvent.keyboard("{Escape}");

  expect(goToPage).not.toHaveBeenCalled();
});

test("closing the controls closes find too", async () => {
  renderReader();
  fireEvent.keyDown(screen.getByRole("region", { name: "Pages" }), { key: "f" });

  await userEvent.click(screen.getByRole("button", { name: "Close page controls" }));

  expect(screen.getByLabelText("Find text")).not.toBeVisible();
});

test("capture is offered only while document text is selected", async () => {
  renderReader();
  expect(screen.queryByRole("button", { name: "Capture selection" })).not.toBeInTheDocument();

  selectPageText();
  await userEvent.click(screen.getByRole("button", { name: "Capture selection" }));

  expect(onCapture).toHaveBeenCalledExactlyOnceWith({ kind: "pdf", page: 7, text: "Page text" });
  expect(screen.getByText("Captured selection on page 7.")).toBeInTheDocument();
});

test("a tap that clears the selection still captures it", () => {
  renderReader();
  onCapture.mockClear();
  selectPageText();
  const capture = screen.getByRole("button", { name: "Capture selection" });

  fireEvent.pointerDown(capture);
  act(() => {
    window.getSelection()?.removeAllRanges();
    document.dispatchEvent(new Event("selectionchange"));
  });
  fireEvent.click(capture);

  expect(onCapture).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Capture selection" })).not.toBeInTheDocument();
});
