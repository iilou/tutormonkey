import JSZip from "jszip";

import { readSlideNotes } from "../slide-notes";

const NOTES_REL_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide";

function notesXml(bodyParagraphs: string[]) {
  const paragraphs = bodyParagraphs.map((text) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree>
    <p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr></p:sp>
    <p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
      <p:txBody>${paragraphs}</p:txBody></p:sp>
    <p:sp><p:nvSpPr><p:cNvPr id="4" name="Number"/><p:cNvSpPr/><p:nvPr><p:ph type="sldNum" idx="5"/></p:nvPr></p:nvSpPr>
      <p:txBody><a:p><a:r><a:t>3</a:t></a:r></a:p></p:txBody></p:sp>
  </p:spTree></p:cSld>
</p:notes>`;
}

async function makeZip(files: Record<string, string>) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) {
    zip.file(name, content);
  }
  return zip.generateAsync({ type: "uint8array" });
}

function slideWithNotes(slidePath: string, target: string) {
  return { slidePath, rels: new Map([["rId2", { type: NOTES_REL_TYPE, target }]]) };
}

test("reads the notes body for each slide in the given order", async () => {
  const bytes = await makeZip({ "ppt/notesSlides/notesSlide7.xml": notesXml(["First line", "Second line"]) });
  const slides = [
    slideWithNotes("ppt/slides/slide3.xml", "../notesSlides/notesSlide7.xml"),
    { slidePath: "ppt/slides/slide1.xml", rels: new Map() },
  ];

  expect(await readSlideNotes(bytes, slides)).toEqual(["First line\nSecond line", ""]);
});

test("gives empty notes when the notes part is missing", async () => {
  const bytes = await makeZip({});
  const slides = [slideWithNotes("ppt/slides/slide1.xml", "../notesSlides/notesSlide1.xml")];

  expect(await readSlideNotes(bytes, slides)).toEqual([""]);
});

test("trims notes that hold only spaces", async () => {
  const bytes = await makeZip({ "ppt/notesSlides/notesSlide1.xml": notesXml(["   "]) });
  const slides = [slideWithNotes("ppt/slides/slide1.xml", "../notesSlides/notesSlide1.xml")];

  expect(await readSlideNotes(bytes, slides)).toEqual([""]);
});
