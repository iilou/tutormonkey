import { screen } from "@testing-library/react";
import { useEffect } from "react";

import { makeDocument } from "@/testing/mocks/handlers";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { DocumentLocation } from "@/types/api";

import { DocumentReader } from "../components/document-reader";
import type { ApplyReaderJump } from "../utils/reader-jump";
import { isSlideInRange } from "../utils/slide-pages";

const SLIDE_COUNT = 30;

vi.mock("../api/download-document", () => ({
  downloadDocument: () => Promise.resolve(new Uint8Array(4)),
}));

vi.mock("../components/slide-reader", () => ({
  SlideReader: FakeSlideReader,
}));

function FakeSlideReader({ jump, applyJump }: {
  jump: { slide: number } | null;
  applyJump: ApplyReaderJump;
}) {
  useEffect(() => {
    if (!jump) return;
    applyJump(jump, () => isSlideInRange(jump.slide, SLIDE_COUNT));
  }, [applyJump, jump]);
  return <p>Slide reader</p>;
}

function renderReader(initialLocation: DocumentLocation | null) {
  const document = makeDocument({ file_type: "slides", file_size: 4 });
  renderWithQueryClient(
    <DocumentReader
      ref={null}
      document={document}
      initialLocation={initialLocation}
      onCapture={() => undefined}
      onContextChange={() => {}}
    />,
  );
}

test("slides documents open the slide reader", async () => {
  renderReader(null);

  expect(await screen.findByText("Slide reader")).toBeInTheDocument();
});

test("test_jump_past_last_slide_fails", async () => {
  renderReader({ kind: "slide", slide: 40 });

  expect(await screen.findByText("This source location is unavailable.")).toBeInTheDocument();
});

test("a jump inside the deck succeeds", async () => {
  renderReader({ kind: "slide", slide: 4 });

  expect(await screen.findByText("Slide reader")).toBeInTheDocument();
  expect(screen.queryByText("This source location is unavailable.")).not.toBeInTheDocument();
});

test("a page citation cannot open in a deck", async () => {
  renderReader({ kind: "pdf", page: 2 });

  expect(await screen.findByText("This source location is unavailable.")).toBeInTheDocument();
});
