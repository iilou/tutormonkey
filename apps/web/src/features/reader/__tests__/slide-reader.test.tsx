import { act, screen } from "@testing-library/react";

import { renderWithQueryClient } from "@/testing/test-utils";

import { SlideReader } from "../components/slide-reader";
import { DocumentIdContext } from "../hooks/use-document-id";

type Viewer = { goToSlide: () => Promise<void>; isRendering: boolean; zoomPercent: number };

const { deckHook } = vi.hoisted(() => ({ deckHook: vi.fn() }));

vi.mock("../hooks/use-slide-deck", () => ({ useSlideDeck: deckHook }));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
});

afterAll(() => vi.unstubAllGlobals());

test("returns to the bookmarked slide after the renderer redraws the list", async () => {
  const viewer = { goToSlide: vi.fn(() => Promise.resolve()), isRendering: false, zoomPercent: 100, clearSearchHighlights() {} };
  const deck = { viewer, slideCount: 30, notes: [], texts: [] };
  deckHook.mockReturnValue({ deck, failed: false });
  const jump = { slide: 20, offset: 0.5 };
  renderWithQueryClient(
    <DocumentIdContext value="doc-1">
      <SlideReader
        bytes={new Uint8Array(4)}
        onRetry={() => {}}
        onCapture={() => undefined}
        onContextChange={() => {}}
        jump={jump}
        applyJump={(_target, move) => void move()}
      />
    </DocumentIdContext>,
  );
  await screen.findByRole("button", { name: "Open slide controls" });
  viewer.goToSlide.mockClear();

  const { onRendered } = deckHook.mock.lastCall![0] as { onRendered: (viewer: Viewer) => void };
  await act(async () => onRendered(viewer));

  expect(viewer.goToSlide).toHaveBeenCalledExactlyOnceWith(19, { behavior: "instant", block: "start" });
});
