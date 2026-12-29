import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";

import { renderWithQueryClient } from "@/testing/test-utils";

import { ReaderControls } from "../components/reader-controls";
import { ReadingFrame } from "../components/reading-frame";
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
        goToPage={() => {}}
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
      <ReadingFrame header={<p>Header</p>}>
        <Reader />
      </ReadingFrame>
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

test("the bar starts collapsed and closes when the page is clicked", async () => {
  renderReader();
  expect(bar()).not.toBeInTheDocument();

  await openBar();
  expect(bar()).toBeInTheDocument();

  await userEvent.click(screen.getByText("Page text"));
  expect(bar()).not.toBeInTheDocument();
});

test("scrolling closes the bar, and it stays closed when the header returns", async () => {
  renderReader();
  await openBar();

  scrollByHand();
  expect(bar()).not.toBeInTheDocument();

  await userEvent.click(screen.getByText("Page text"));
  expect(bar()).not.toBeInTheDocument();
});

test("Escape closes the bar and returns to its button", async () => {
  renderReader();
  await openBar();

  await userEvent.keyboard("{Escape}");

  expect(screen.getByRole("button", { name: "Open page controls" })).toHaveFocus();
});

test("the bar stays open while typing a page number", async () => {
  renderReader();
  await openBar();
  await userEvent.click(screen.getByLabelText("Page"));

  scrollByHand();

  expect(bar()).toBeInTheDocument();
});

test("the bar stays open while searching", async () => {
  renderReader();
  fireEvent.keyDown(screen.getByRole("region", { name: "Pages" }), { key: "f" });

  scrollByHand();
  await userEvent.click(screen.getByText("Page text"));

  expect(bar()).toBeInTheDocument();
  expect(screen.getByLabelText("Find text")).toBeVisible();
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
