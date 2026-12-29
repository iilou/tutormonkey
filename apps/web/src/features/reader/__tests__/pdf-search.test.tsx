import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { createRef } from "react";

import { PdfSearch } from "../components/pdf-search";

function makePdf(pages: (string | null)[]) {
  const getPage = async (number: number) => {
    const text = pages[number - 1];
    if (text === null) {
      throw new Error("damaged");
    }
    return { getTextContent: async () => ({ items: [{ str: text, hasEOL: false }] }) };
  };
  return { numPages: pages.length, getPage } as unknown as PDFDocumentProxy;
}

async function searchFor(term: string, pages: (string | null)[]) {
  const goToPage = vi.fn();
  render(
    <PdfSearch document={makePdf(pages)} page={1} goToPage={goToPage} highlight={() => {}} inputRef={createRef()} />,
  );
  await userEvent.type(screen.getByRole("searchbox", { name: "Find in PDF" }), `${term}{Enter}`);
  return goToPage;
}

test("a damaged page doesn't stop the search", async () => {
  const goToPage = await searchFor("cell", ["intro", null, "a cell"]);

  expect(await screen.findByText("1 matching page, 1 page couldn’t be read")).toBeInTheDocument();
  expect(goToPage).toHaveBeenCalledWith(3);
});

test("says so when no page can be read", async () => {
  await searchFor("cell", [null, null]);

  expect(await screen.findByText("Couldn’t search this PDF.")).toBeInTheDocument();
});
