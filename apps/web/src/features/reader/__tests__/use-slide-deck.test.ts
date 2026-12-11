import { act, renderHook, waitFor } from "@testing-library/react";

import { useSlideDeck } from "../hooks/use-slide-deck";

type ViewerOptions = {
  onSlideChange: (index: number) => void;
  onRenderComplete: () => void;
};

const { viewers, FakeViewer } = vi.hoisted(() => {
  const created: { options: ViewerOptions; isRendering: boolean; goToSlide: ReturnType<typeof vi.fn> }[] = [];
  class Viewer {
    options: ViewerOptions;
    isRendering = false;
    slideCount = 30;
    zoomPercent = 100;
    goToSlide = vi.fn(() => Promise.resolve());
    presentationData = { slides: [] };

    constructor(_container: HTMLElement, options: ViewerOptions) {
      this.options = options;
      created.push(this);
    }

    open() {
      return Promise.resolve();
    }

    destroy() {}
  }
  return { viewers: created, FakeViewer: Viewer };
});

vi.mock("@aiden0z/pptx-renderer", () => ({
  PptxViewer: FakeViewer,
  RECOMMENDED_ZIP_LIMITS: {},
  buildTextIndex: () => [],
}));

vi.mock("../utils/slide-notes", () => ({
  readSlideNotes: () => Promise.resolve([]),
}));

afterEach(() => {
  viewers.length = 0;
});

function renderDeck(currentSlide: () => number, onSlideChange = vi.fn()) {
  const stage = { current: document.createElement("div") };
  const viewport = { current: document.createElement("div") };
  const bytes = new Uint8Array(4);
  const hook = renderHook(() =>
    useSlideDeck({ bytes, stage, viewport, showNotes: true, onSlideChange, currentSlide }),
  );
  return { hook, onSlideChange };
}

test("returns to the current slide after the renderer redraws the list", async () => {
  const { hook } = renderDeck(() => 20);
  await waitFor(() => expect(hook.result.current.deck).not.toBeNull());
  const viewer = viewers[0];

  act(() => viewer.options.onRenderComplete());

  expect(viewer.goToSlide).toHaveBeenCalledWith(19, { behavior: "instant", block: "start" });
});

test("ignores slide changes reported while the renderer redraws", async () => {
  const { hook, onSlideChange } = renderDeck(() => 20);
  await waitFor(() => expect(hook.result.current.deck).not.toBeNull());
  const viewer = viewers[0];

  viewer.isRendering = true;
  act(() => viewer.options.onSlideChange(12));
  viewer.isRendering = false;
  act(() => viewer.options.onSlideChange(21));

  expect(onSlideChange).toHaveBeenCalledTimes(1);
  expect(onSlideChange).toHaveBeenCalledWith(22);
});
