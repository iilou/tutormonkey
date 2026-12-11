import JSZip from "jszip";

type SlideParts = {
  slidePath: string;
  rels: ReadonlyMap<string, { type: string; target: string }>;
};

const PRESENTATION_NAMESPACE = "http://schemas.openxmlformats.org/presentationml/2006/main";
const DRAWING_NAMESPACE = "http://schemas.openxmlformats.org/drawingml/2006/main";

export async function readSlideNotes(bytes: Uint8Array, slides: readonly SlideParts[]): Promise<string[]> {
  const zip = await JSZip.loadAsync(bytes);
  return Promise.all(slides.map((slide) => readOneSlideNotes(zip, slide)));
}

async function readOneSlideNotes(zip: JSZip, slide: SlideParts) {
  const notesPath = findNotesPath(slide);
  if (!notesPath) {
    return "";
  }
  const notesFile = zip.file(notesPath);
  if (!notesFile) {
    return "";
  }
  const xml = await notesFile.async("string");
  return readNotesBody(xml);
}

function findNotesPath(slide: SlideParts) {
  for (const relation of slide.rels.values()) {
    if (relation.type.endsWith("/notesSlide")) {
      return resolvePartPath(slide.slidePath, relation.target);
    }
  }
  return null;
}

function resolvePartPath(fromPath: string, target: string) {
  if (target.startsWith("/")) {
    return target.slice(1);
  }
  const parts = fromPath.split("/").slice(0, -1);
  for (const piece of target.split("/")) {
    if (piece === "..") {
      parts.pop();
    } else if (piece !== ".") {
      parts.push(piece);
    }
  }
  return parts.join("/");
}

function readNotesBody(xml: string) {
  const notes = new DOMParser().parseFromString(xml, "application/xml");
  const shapes = Array.from(notes.getElementsByTagNameNS(PRESENTATION_NAMESPACE, "sp"));
  const body = shapes.find(isBodyPlaceholder);
  if (!body) {
    return "";
  }
  const paragraphs = Array.from(body.getElementsByTagNameNS(DRAWING_NAMESPACE, "p"));
  const lines = paragraphs.map(readParagraph);
  return lines.join("\n").trim();
}

function isBodyPlaceholder(shape: Element) {
  const placeholder = shape.getElementsByTagNameNS(PRESENTATION_NAMESPACE, "ph")[0];
  return placeholder?.getAttribute("type") === "body";
}

function readParagraph(paragraph: Element) {
  const runs = Array.from(paragraph.getElementsByTagNameNS(DRAWING_NAMESPACE, "t"));
  return runs.map((run) => run.textContent ?? "").join("");
}
