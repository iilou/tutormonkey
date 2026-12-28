import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useEffect, useState } from "react";

import { API_URL, makeNote } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Note } from "@/types/api";

import { NotesPanel } from "../components/notes-panel";
import type { NotesView } from "../components/notes-view-switch";
import { useNotesWorkspace } from "../hooks/use-notes-workspace";
import { findPlace, moveInOutline, toOutline } from "../utils/outline";

type Sent = { method: string; body: unknown };

function serveNotes(initial: Note[]) {
  let notes = initial;
  const sent: Sent[] = [];
  const find = (id: unknown) => notes.find((item) => item.id === id);
  const update = (id: unknown, changes: Partial<Note>) => {
    notes = notes.map((item) => (item.id === id ? { ...item, ...changes } : item));
    return HttpResponse.json(find(id));
  };
  server.use(
    http.get(`${API_URL}/courses/course-1/notes`, () => HttpResponse.json(notes)),
    http.post(`${API_URL}/courses/course-1/notes`, async ({ request }) => {
      const body = (await request.json()) as { title: string; content: string; parent_id: string; after_id: string };
      sent.push({ method: "POST", body });
      const { title, content, parent_id, after_id } = body;
      const created = makeNote({ id: "note-new", citations: [], content, parent_id, title: title || "Written title" });
      const beforeId = after_id ? findPlace(toOutline(notes), after_id).beforeId : null;
      notes = moveInOutline([...notes, created], created.id, { parentId: parent_id, beforeId });
      return HttpResponse.json(created, { status: 201 });
    }),
    http.patch(`${API_URL}/notes/:id`, async ({ request, params }) => {
      const body = (await request.json()) as Partial<Note>;
      sent.push({ method: "PATCH", body });
      return update(params.id, body);
    }),
    http.put(`${API_URL}/notes/:id/place`, async ({ request, params }) => {
      const body = (await request.json()) as { parent_id: string | null; before_id: string | null };
      sent.push({ method: "PUT", body });
      notes = moveInOutline(notes, String(params.id), { parentId: body.parent_id, beforeId: body.before_id });
      return HttpResponse.json(find(params.id));
    }),
    http.post(`${API_URL}/notes/:id/page-links`, async ({ request, params }) => {
      const body = (await request.json()) as { document_id: string; page: number };
      sent.push({ method: "POST", body });
      const { document_id, page } = body;
      const link = { id: "link-1", document_id, display_name: "DDIA.pdf", location: { kind: "pdf" as const, page } };
      return update(params.id, { page_links: [link] });
    }),
    http.delete(`${API_URL}/notes/:id/page-links/:linkId`, ({ params }) => {
      update(params.id, { page_links: [] });
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(`${API_URL}/notes/:id`, ({ params }) => {
      const gone = new Set([params.id]);
      notes = notes.filter((item) => {
        if (gone.has(item.id) || gone.has(item.parent_id ?? "")) {
          gone.add(item.id);
          return false;
        }
        return true;
      });
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

function section(id: string, title: string, parentId: string | null = null, changes: Partial<Note> = {}) {
  return makeNote({ id, title, parent_id: parentId, content: `About ${title}`, citations: [], ...changes });
}

const tree = [
  section("storage", "Storage"),
  section("indexes", "Indexes", "storage"),
  section("hash", "Hash", "indexes"),
  section("scaling", "Scaling"),
];

function Panel({ onDeleted = () => {}, view }: { onDeleted?: () => void; view?: NotesView }) {
  const workspace = useNotesWorkspace("course-1");
  const [isElsewhere, setIsElsewhere] = useState(false);
  const notes = (
    <NotesPanel
      courseId="course-1"
      openPage={{ documentId: "doc-1", documentName: "DDIA.pdf", fileType: "pdf", page: 34, pageCount: 600 }}
      workspace={workspace}
      onDeleted={onDeleted}
      view={view}
      onViewChange={view && (() => {})}
    />
  );
  return (
    <>
      <button onClick={() => setIsElsewhere(!isElsewhere)}>Move the notes</button>
      <output>{workspace.editor.hasUnsaved ? "Unsaved" : "Saved"}</output>
      {isElsewhere ? <aside>{notes}</aside> : notes}
    </>
  );
}

let showSection: (noteId: string) => void;

beforeEach(() => {
  const watched: { section: Element; report: (section: Element) => void }[] = [];
  showSection = (noteId) => {
    act(() => {
      watched
        .filter(({ section }) => section.getAttribute("data-note-id") === noteId)
        .forEach(({ section, report }) => report(section));
    });
  };
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private callback: (entries: Pick<IntersectionObserverEntry, "target" | "isIntersecting">[]) => void) {}
      observe(section: Element) {
        const report = (target: Element) => this.callback([{ target, isIntersecting: true }]);
        watched.push({ section, report });
        if (!section.getAttribute("data-note-id")?.startsWith("far-")) {
          report(section);
        }
      }
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

async function findOutline() {
  return screen.findByRole("list", { name: "Outline" });
}

function outlineTitles() {
  const items = within(screen.getByRole("list", { name: "Outline" })).getAllByRole("listitem");
  return items.map((item) => "-".repeat(Number(item.dataset.depth)) + item.querySelector("[title]:not([aria-label])")?.getAttribute("title"));
}

async function chooseAction(title: string, action: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Actions for ${title}` }));
  await userEvent.click(screen.getByRole("menuitem", { name: action }));
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

test("opens on the outline, reads from the chosen section and goes back", async () => {
  serveNotes(tree);
  renderWithQueryClient(<Panel />);
  await findOutline();
  expect(outlineTitles()).toEqual(["-Storage", "--Indexes", "---Hash", "-Scaling"]);
  expect(screen.queryByRole("heading", { name: "Hash" })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Hash" }));

  expect(screen.getByRole("heading", { name: "Storage", level: 3 })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Hash", level: 5 })).toBeInTheDocument();
  expect(screen.getByText("About Hash")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Back to outline from Storage › Indexes › Hash" }));

  expect(screen.getByRole("button", { name: "Hash" })).toHaveAttribute("aria-current", "true");
});

test("another document in the course opens at the same section", async () => {
  serveNotes(tree);
  const first = renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Hash" }));
  first.unmount();

  renderWithQueryClient(<Panel />);

  expect(await screen.findByRole("button", { name: "Back to outline from Storage › Indexes › Hash" })).toBeInTheDocument();
});

test("scrolling the text changes where you are", async () => {
  serveNotes(tree);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    return tree.findIndex((note) => note.id === this.dataset.noteId) * 100;
  });
  renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Storage" }));
  const area = screen.getByRole("heading", { name: "Storage" }).closest("section")?.parentElement as HTMLElement;

  area.scrollTop = 190;
  fireEvent.scroll(area);

  expect(screen.getByRole("button", { name: "Back to outline from Storage › Indexes › Hash" })).toBeInTheDocument();
});

test("keeps the section in place when the panel changes size", async () => {
  serveNotes(tree);
  const resize: ((entries: ResizeObserverEntry[]) => void)[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: (entries: ResizeObserverEntry[]) => void) {
        resize.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  let sectionHeight = 100;
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    return tree.findIndex((note) => note.id === this.dataset.noteId) * sectionHeight;
  });
  renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Hash" }));
  const area = screen.getByRole("heading", { name: "Hash" }).closest("section")?.parentElement as HTMLElement;
  expect(area.scrollTop).toBe(200);

  sectionHeight = 60;
  resize.forEach((callback) => callback([]));

  expect(area.scrollTop).toBe(120);
  vi.unstubAllGlobals();
});

test("remembers collapsed sections and opens them when something inside is chosen", async () => {
  serveNotes(tree);
  const first = renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Collapse Storage" }));
  expect(outlineTitles()).toEqual(["-Storage", "-Scaling"]);
  first.unmount();

  renderWithQueryClient(<Panel />);
  await findOutline();
  expect(outlineTitles()).toEqual(["-Storage", "-Scaling"]);

  await userEvent.type(screen.getByRole("searchbox", { name: "Find a section" }), "hash");
  expect(screen.getByText("Storage › Indexes")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Move Hash" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /^Hash/ }));
  await userEvent.click(screen.getByRole("button", { name: /^Back to outline/ }));

  expect(outlineTitles()).toEqual(["-Storage", "--Indexes", "---Hash", "-Scaling"]);
});

test("says when no title matches", async () => {
  serveNotes(tree);
  renderWithQueryClient(<Panel />);

  await userEvent.type(await screen.findByRole("searchbox", { name: "Find a section" }), "zebra");

  expect(screen.getByText("No section has “zebra” in its title.")).toBeInTheDocument();
});

test("moves a section from the menu and puts it back", async () => {
  const sent = serveNotes(tree);
  renderWithQueryClient(<Panel />);
  await chooseAction("Indexes", "Move to…");
  const dialog = screen.getByRole("dialog", { name: "Move “Indexes” to" });
  const targets = within(dialog).getAllByRole("listitem").map((item) => item.textContent);
  expect(targets).toEqual(["Top level", "Storage", "Scaling"]);

  await userEvent.click(within(dialog).getByRole("button", { name: "Scaling" }));

  expect(await screen.findByText("Moved to Scaling › Indexes.")).toBeInTheDocument();
  expect(outlineTitles()).toEqual(["-Storage", "-Scaling", "--Indexes", "---Hash"]);

  await userEvent.click(screen.getByRole("button", { name: "Undo" }));

  await waitFor(() => expect(outlineTitles()).toEqual(["-Storage", "--Indexes", "---Hash", "-Scaling"]));
  expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  expect(sent).toEqual([
    { method: "PUT", body: { parent_id: "scaling", before_id: null } },
    { method: "PUT", body: { parent_id: "storage", before_id: null } },
  ]);
});

test("a refused move goes back and says why", async () => {
  serveNotes(tree);
  server.use(
    http.put(`${API_URL}/notes/:id/place`, () => HttpResponse.json({ detail: "These notes have changed." }, { status: 409 })),
  );
  renderWithQueryClient(<Panel />);
  await chooseAction("Scaling", "Move to…");
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Storage" }));

  expect(await screen.findByText("These notes have changed.")).toBeInTheDocument();
  expect(outlineTitles()).toEqual(["-Storage", "--Indexes", "---Hash", "-Scaling"]);
  expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
});

test("the keyboard drags a section to another level", async () => {
  const sent = serveNotes(tree);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const row = this.closest("li");
    const index = row ? [...(row.parentElement?.children ?? [])].indexOf(row) : tree.length - 1;
    return new DOMRect(0, index * 30, 300, 30);
  });
  renderWithQueryClient(<Panel />);
  const grip = await screen.findByRole("button", { name: "Move Scaling" });
  grip.focus();

  fireEvent.keyDown(grip, { code: "Space" });
  await screen.findByText("Scaling goes last at the top level.");
  fireEvent.keyDown(grip, { code: "ArrowRight" });
  await screen.findByText("Scaling goes last inside Storage.");
  fireEvent.keyDown(grip, { code: "Space" });

  await waitFor(() => expect(sent).toEqual([{ method: "PUT", body: { parent_id: "storage", before_id: null } }]));
});

test("a new section goes after the selected one, and a half-written one survives moving the notes", async () => {
  const sent = serveNotes(tree);
  renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Indexes" }));
  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  const form = screen.getByRole("form", { name: "New section" });
  expect(within(form).getByLabelText("Title")).toHaveFocus();
  expect(within(form).getByRole("button", { name: "Save" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Text"), "**Key** idea");

  await userEvent.click(screen.getByRole("button", { name: "Move the notes" }));
  expect(within(screen.getByRole("complementary")).getByLabelText("Text")).toHaveValue("**Key** idea");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Written title", level: 4 })).toBeInTheDocument();
  expect(sent).toEqual([
    {
      method: "POST",
      body: { title: "", content: "**Key** idea", parent_id: "storage", after_id: "indexes" },
    },
  ]);
  expect(screen.getByText("Key").tagName).toBe("STRONG");
  expect(screen.queryByRole("form")).not.toBeInTheDocument();
});

test("a new section opens right under the text, without the space that lets jumps reach the top", async () => {
  serveNotes(tree);
  renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Scaling" }));
  const last = screen.getByRole("heading", { name: "Scaling" }).closest("section");
  expect(last).toHaveClass("min-h-full");

  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  expect(last).not.toHaveClass("min-h-full");

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(last).toHaveClass("min-h-full");
});

test("a far section shows plain text until it scrolls into view", async () => {
  const many = Array.from({ length: 40 }, (_, index) =>
    section(`far-${index}`, `Part ${index}`, null, { content: `**Point** ${index}` }),
  );
  serveNotes(many);
  renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Part 0" }));

  const last = screen.getByRole("region", { name: "Part 39" });
  expect(within(last).getByText("**Point** 39")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Part 0" })).getByText("Point").tagName).toBe("STRONG");

  showSection("far-39");

  expect(within(last).getByText("Point").tagName).toBe("STRONG");
  expect(within(last).getByRole("button", { name: "Actions for Part 39" })).toBeEnabled();
});

test("typing in a section doesn't re-render the page around it", async () => {
  serveNotes(tree);
  const onRender = vi.fn();
  function PageAround() {
    const workspace = useNotesWorkspace("course-1");
    useEffect(() => onRender());
    return (
      <NotesPanel
        courseId="course-1"
        openPage={{ documentId: "doc-1", documentName: "DDIA.pdf", fileType: "pdf", page: 34, pageCount: 600 }}
        workspace={workspace}
        onDeleted={() => {}}
      />
    );
  }
  renderWithQueryClient(<PageAround />);
  await userEvent.click(await screen.findByRole("button", { name: "Scaling" }));
  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  await userEvent.type(screen.getByLabelText("Title"), "S");
  onRender.mockClear();

  await userEvent.type(screen.getByLabelText("Title"), "harding");
  await userEvent.type(screen.getByLabelText("Text"), "Split it");

  expect(onRender).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Title")).toHaveValue("Sharding");
});

test("a new section can be made any level that fits where it goes", async () => {
  const sent = serveNotes(tree);
  renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Scaling" }));
  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  expect(screen.getByRole("button", { name: "Heading 1" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Heading 3" })).toBeDisabled();

  await userEvent.type(screen.getByLabelText("Title"), "Sharding{Enter}Split it");
  expect(screen.getByLabelText("Text")).toHaveValue("Split it");
  await userEvent.click(screen.getByRole("button", { name: "Heading 2" }));
  await userEvent.click(screen.getByLabelText("Text"));
  await userEvent.keyboard("{Control>}{Enter}{/Control}");

  expect(await screen.findByRole("heading", { name: "Sharding", level: 4 })).toBeInTheDocument();
  expect(sent).toEqual([
    { method: "POST", body: { title: "Sharding", content: "Split it", parent_id: "scaling", after_id: null } },
  ]);
});

test("editing can change a section's level", async () => {
  const sent = serveNotes(tree);
  renderWithQueryClient(<Panel />);
  await chooseAction("Scaling", "Edit");
  expect(screen.queryByRole("heading", { name: "Scaling" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Heading 2" }));
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Scaling", level: 4 })).toBeInTheDocument();
  expect(sent).toEqual([
    { method: "PATCH", body: { title: "Scaling", content: "About Scaling" } },
    { method: "PUT", body: { parent_id: "storage", before_id: null } },
  ]);
});

test("the first section can be only a title", async () => {
  const sent = serveNotes([]);
  renderWithQueryClient(<Panel />);
  await screen.findByText("No notes yet");
  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  await userEvent.type(screen.getByLabelText("Title"), "Storage");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Storage" })).toBeInTheDocument();
  expect(sent[0].body).toEqual({ title: "Storage", content: "", parent_id: null, after_id: null });
});

test("adds inside a section, but not past level 4", async () => {
  const sent = serveNotes([...tree.slice(0, 3), section("buckets", "Buckets", "hash")]);
  renderWithQueryClient(<Panel />);
  await userEvent.click(await screen.findByRole("button", { name: "Actions for Buckets" }));
  expect(screen.queryByRole("menuitem", { name: "Add section inside" })).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");

  await chooseAction("Hash", "Add section inside");
  await userEvent.type(screen.getByLabelText("Title"), "Collisions");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Collisions" })).toBeInTheDocument();
  expect(sent[0].body).toMatchObject({ parent_id: "hash", after_id: "buckets" });
});

test("keeps the draft when saving fails", async () => {
  serveNotes([]);
  server.use(
    http.post(`${API_URL}/courses/course-1/notes`, () =>
      HttpResponse.json({ detail: "Too many requests." }, { status: 429 }),
    ),
  );
  renderWithQueryClient(<Panel />);
  await screen.findByText("No notes yet");
  await userEvent.click(screen.getByRole("button", { name: "New section" }));
  await userEvent.type(screen.getByLabelText("Text"), "Mine");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
  expect(screen.getByLabelText("Text")).toHaveValue("Mine");
});

test("edits the title and text", async () => {
  const sent = serveNotes([section("a", "Cell energy", null, { content: "Old" })]);
  renderWithQueryClient(<Panel />);
  await chooseAction("Cell energy", "Edit");
  expect(screen.getByLabelText("Text")).toHaveFocus();
  await userEvent.clear(screen.getByLabelText("Title"));
  await userEvent.type(screen.getByLabelText("Title"), "ATP");
  await userEvent.clear(screen.getByLabelText("Text"));
  await userEvent.type(screen.getByLabelText("Text"), "New");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "ATP" })).toBeInTheDocument();
  expect(screen.getByText("New")).toBeVisible();
  expect(sent).toEqual([{ method: "PATCH", body: { title: "ATP", content: "New" } }]);
});

test("reports unsaved text and clears it on cancel", async () => {
  serveNotes([section("a", "Cell energy", null, { content: "Old" })]);
  renderWithQueryClient(<Panel />);
  await chooseAction("Cell energy", "Edit");
  expect(screen.getByRole("status")).toHaveTextContent("Saved");

  await userEvent.type(screen.getByLabelText("Text"), "!");
  expect(screen.getByRole("status")).toHaveTextContent("Unsaved");

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("status")).toHaveTextContent("Saved");
  expect(screen.getByText("Old")).toBeInTheDocument();
});

test("deleting says how much goes with it", async () => {
  serveNotes(tree);
  const onDeleted = vi.fn();
  renderWithQueryClient(<Panel onDeleted={onDeleted} />);

  await chooseAction("Storage", "Delete");
  expect(screen.getByText("“Storage” and the 2 sections inside it are deleted permanently.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(outlineTitles()).toHaveLength(4);

  await chooseAction("Storage", "Delete");
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(outlineTitles()).toEqual(["-Scaling"]));
  expect(onDeleted).toHaveBeenCalledOnce();
});

test("links the open page, refuses a bad number and removes the link", async () => {
  const sent = serveNotes([section("a", "Data warehouse")]);
  renderWithQueryClient(<Panel />);
  await chooseAction("Data warehouse", "Link page");
  const field = screen.getByLabelText("Page in DDIA");
  expect(field).toHaveValue("34");
  await userEvent.clear(field);
  await userEvent.type(field, "601");
  expect(screen.getByText("Enter a number from 1 to 600.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Link" })).toBeDisabled();
  await userEvent.clear(field);
  await userEvent.type(field, "35");
  await userEvent.click(screen.getByRole("button", { name: "Link" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  await userEvent.click(screen.getByRole("button", { name: "Data warehouse" }));
  expect(screen.getByRole("link", { name: "DDIA, page 35" })).toHaveAttribute("href", "/documents/doc-1?sourcePage=35");
  expect(sent).toEqual([{ method: "POST", body: { document_id: "doc-1", page: 35 } }]);

  await userEvent.click(screen.getByRole("button", { name: "Remove link to DDIA, page 35" }));
  await waitFor(() => expect(screen.queryByRole("link", { name: "DDIA, page 35" })).not.toBeInTheDocument());
});

test("Full shows outline and text together when there is room", async () => {
  serveNotes(tree);
  const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(900);
  const wide = renderWithQueryClient(<Panel view="full" />);
  await findOutline();
  expect(screen.getByRole("heading", { name: "Hash" })).toBeInTheDocument();
  wide.unmount();

  width.mockReturnValue(500);
  renderWithQueryClient(<Panel view="full" />);
  await findOutline();
  expect(screen.queryByRole("heading", { name: "Hash" })).not.toBeInTheDocument();
});

test("offers a retry when loading fails", async () => {
  server.use(http.get(`${API_URL}/courses/course-1/notes`, () => new HttpResponse(null, { status: 500 })));
  renderWithQueryClient(<Panel />);
  const retry = await screen.findByRole("button", { name: "Try again" });
  serveNotes(tree);

  await userEvent.click(retry);

  expect(await findOutline()).toBeInTheDocument();
});
