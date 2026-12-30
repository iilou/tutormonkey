import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ReadingFrame } from "../components/reading-frame";

function stubPointer(kind: "coarse" | "fine") {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === `(pointer: ${kind})` }));
}

beforeEach(() => stubPointer("coarse"));

afterEach(() => vi.unstubAllGlobals());

function isHeaderHidden() {
  return screen.getByRole("button", { name: "Back to library" }).parentElement?.classList.contains("-translate-y-full");
}

function renderFrame() {
  render(
    <ReadingFrame header={<button type="button">Back to library</button>}>
      <div role="region" aria-label="Pages" tabIndex={0} data-reader-scroll>
        <p>Page text</p>
      </div>
      <div role="log" aria-label="Chat" tabIndex={0}>
        <input aria-label="Question" />
      </div>
    </ReadingFrame>,
  );
  const pages = screen.getByRole("region", { name: "Pages" });
  Object.defineProperty(pages, "scrollHeight", { value: 10_000 });
  Object.defineProperty(pages, "clientHeight", { value: 1000 });
  return pages;
}

function scrollTo(element: HTMLElement, top: number) {
  element.scrollTop = top;
  fireEvent.scroll(element);
}

function readByWheel(pages: HTMLElement) {
  fireEvent.wheel(screen.getByText("Page text"));
  scrollTo(pages, 300);
}

test.each([
  ["wheel", () => fireEvent.wheel(screen.getByText("Page text"))],
  ["touch", () => fireEvent.touchMove(screen.getByText("Page text"))],
  ["scrollbar", () => fireEvent.pointerDown(screen.getByRole("region", { name: "Pages" }))],
  ["space key", () => fireEvent.keyDown(screen.getByRole("region", { name: "Pages" }), { key: " " })],
])("scrolling the document by %s down hides the header", (_name, startScrolling) => {
  const pages = renderFrame();

  startScrolling();
  scrollTo(pages, 300);

  expect(isHeaderHidden()).toBe(true);
});

test("scrolling up at all brings the header back", () => {
  const pages = renderFrame();
  readByWheel(pages);

  scrollTo(pages, 290);

  expect(isHeaderHidden()).toBe(false);
});

test("a finger resting on the page doesn't flick the header", () => {
  const pages = renderFrame();
  readByWheel(pages);

  scrollTo(pages, 298);

  expect(isHeaderHidden()).toBe(true);
});

test("bouncing at the end of the document keeps the header hidden", () => {
  const pages = renderFrame();
  readByWheel(pages);

  scrollTo(pages, 9080);
  scrollTo(pages, 9000);

  expect(isHeaderHidden()).toBe(true);
});

test("the header stays on a computer", () => {
  stubPointer("fine");
  const pages = renderFrame();

  readByWheel(pages);

  expect(isHeaderHidden()).toBe(false);
});

test("a jump made by the app keeps the header", () => {
  const pages = renderFrame();

  scrollTo(pages, 5000);

  expect(isHeaderHidden()).toBe(false);
});

test.each([
  ["clicking the page", () => fireEvent.click(screen.getByText("Page text"))],
  ["a shortcut", () => fireEvent.keyDown(screen.getByRole("region", { name: "Pages" }), { key: "i" })],
  ["focusing the header", () => screen.getByRole("button", { name: "Back to library" }).focus()],
  ["typing elsewhere", () => fireEvent.keyDown(screen.getByLabelText("Question"), { key: " " })],
])("%s brings the header back", async (_name, act) => {
  const pages = renderFrame();
  readByWheel(pages);

  act();

  await waitFor(() => expect(isHeaderHidden()).toBe(false));
});

test("scrolling the chat leaves the header alone", () => {
  renderFrame();
  const chat = screen.getByRole("log", { name: "Chat" });

  fireEvent.wheel(chat);
  scrollTo(chat, 300);

  expect(isHeaderHidden()).toBe(false);
});
