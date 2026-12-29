import { fireEvent, render, screen } from "@testing-library/react";

import { ReadingFrame } from "../components/reading-frame";
import { useIsReading } from "../hooks/use-is-reading";

function Mode() {
  return <p>{useIsReading() ? "Header hidden" : "Header shown"}</p>;
}

function renderFrame() {
  render(
    <ReadingFrame header={<button type="button">Back to library</button>}>
      <Mode />
      <div role="region" aria-label="Pages" tabIndex={0} data-reader-scroll>
        <p>Page text</p>
      </div>
      <div role="log" aria-label="Chat" tabIndex={0}>
        <input aria-label="Question" />
      </div>
    </ReadingFrame>,
  );
  return screen.getByRole("region", { name: "Pages" });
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
])("scrolling the document by %s hides the header", (_name, startScrolling) => {
  const pages = renderFrame();

  startScrolling();
  scrollTo(pages, 300);

  expect(screen.getByText("Header hidden")).toBeInTheDocument();
});

test("scrolling up keeps the header hidden until the top", () => {
  const pages = renderFrame();
  readByWheel(pages);

  scrollTo(pages, 100);
  expect(screen.getByText("Header hidden")).toBeInTheDocument();

  scrollTo(pages, 0);
  expect(screen.getByText("Header shown")).toBeInTheDocument();
});

test("a jump made by the app keeps the header", () => {
  const pages = renderFrame();

  scrollTo(pages, 5000);

  expect(screen.getByText("Header shown")).toBeInTheDocument();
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

  expect(await screen.findByText("Header shown")).toBeInTheDocument();
});

test("scrolling the chat leaves the header alone", () => {
  renderFrame();
  const chat = screen.getByRole("log", { name: "Chat" });

  fireEvent.wheel(chat);
  scrollTo(chat, 300);

  expect(screen.getByText("Header shown")).toBeInTheDocument();
});
