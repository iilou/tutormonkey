import { fireEvent, screen } from "@testing-library/react";
import { useRef } from "react";

import { renderWithQueryClient } from "@/testing/test-utils";

import { ReaderControls } from "../components/reader-controls";
import { DocumentIdContext } from "../hooks/use-document-id";
import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEP } from "../utils/zoom";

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

function Harness({ page, zoom, goToPage, setZoom }: { page: number; zoom: number; goToPage: () => void; setZoom: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  return (
    <div ref={root}>
      <div ref={content} tabIndex={0} aria-label="Pages" role="region" />
      <ReaderControls
        unit="page"
        page={page}
        numPages={10}
        spot={{ current: { page, offset: 0 } }}
        goToPage={goToPage}
        zoom={zoom}
        setZoom={setZoom}
        content={content}
        keyTarget={root}
        onCapture={() => undefined}
        onHeightChange={() => {}}
        renderSearch={(inputRef) => <input ref={inputRef} aria-label="Find text" />}
      />
    </div>
  );
}

function renderControls(page: number, zoom: number) {
  const goToPage = vi.fn();
  const setZoom = vi.fn();
  renderWithQueryClient(
    <DocumentIdContext value="doc-1">
      <Harness page={page} zoom={zoom} goToPage={goToPage} setZoom={setZoom} />
    </DocumentIdContext>,
  );
  return { goToPage, setZoom, pages: screen.getByRole("region", { name: "Pages" }) };
}

test("comma and period turn the page", () => {
  const { goToPage, pages } = renderControls(5, 100);

  fireEvent.keyDown(pages, { key: "," });
  fireEvent.keyDown(pages, { key: "." });

  expect(goToPage.mock.calls).toEqual([[4], [6]]);
});

test("page keys stop at the first and last page", () => {
  const first = renderControls(1, 100);
  fireEvent.keyDown(first.pages, { key: "," });
  expect(first.goToPage).not.toHaveBeenCalled();
});

test("period on the last page does nothing", () => {
  const { goToPage, pages } = renderControls(10, 100);

  fireEvent.keyDown(pages, { key: "." });

  expect(goToPage).not.toHaveBeenCalled();
});

test("minus and equals zoom by one step", () => {
  const middle = renderControls(1, 100);
  fireEvent.keyDown(middle.pages, { key: "-" });
  fireEvent.keyDown(middle.pages, { key: "=" });
  expect(middle.setZoom.mock.calls).toEqual([[100 - ZOOM_STEP], [100 + ZOOM_STEP]]);
});

test.each([
  [MIN_ZOOM, "-"],
  [MAX_ZOOM, "="],
])("zoom stays put at the limit %i%% on %s", (zoom, key) => {
  const { setZoom, pages } = renderControls(1, zoom);

  fireEvent.keyDown(pages, { key });

  expect(setZoom).not.toHaveBeenCalled();
});

test("f opens find and focuses its box, also when it is already open", async () => {
  const { pages } = renderControls(1, 100);

  fireEvent.keyDown(pages, { key: "f" });
  const findBox = await screen.findByLabelText("Find text");
  expect(findBox).toHaveFocus();

  pages.focus();
  fireEvent.keyDown(pages, { key: "f" });
  expect(findBox).toHaveFocus();
});
