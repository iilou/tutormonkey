import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";

import { API_URL, makeNote } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Note } from "@/types/api";

import { NotesPanel } from "../components/notes-panel";
import { useNotesEditor } from "../hooks/use-notes-editor";

type Sent = { method: string; body: unknown };

function serveNotes(initial: Note[]) {
  let notes = initial;
  const sent: Sent[] = [];
  server.use(
    http.get(`${API_URL}/courses/course-1/notes`, () => HttpResponse.json(notes)),
    http.post(`${API_URL}/courses/course-1/notes`, async ({ request }) => {
      const body = (await request.json()) as Partial<Note>;
      sent.push({ method: "POST", body });
      const created = makeNote({
        id: "note-new",
        citations: [],
        ...body,
        title: body.title || "Written title",
      });
      notes = [created, ...notes];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.patch(`${API_URL}/notes/:id`, async ({ request, params }) => {
      const body = (await request.json()) as Partial<Note>;
      sent.push({ method: "PATCH", body });
      notes = notes.map((item) => (item.id === params.id ? { ...item, ...body } : item));
      return HttpResponse.json(notes.find((item) => item.id === params.id));
    }),
    http.delete(`${API_URL}/notes/:id`, ({ params }) => {
      notes = notes.filter((item) => item.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

function Panel({ onDeleted = () => {} }: { onDeleted?: () => void }) {
  const editor = useNotesEditor("course-1");
  const [isElsewhere, setIsElsewhere] = useState(false);
  const notes = <NotesPanel courseId="course-1" documentId="doc-1" editor={editor} onDeleted={onDeleted} />;
  return (
    <>
      <button onClick={() => setIsElsewhere(!isElsewhere)}>Move the notes</button>
      <output>{editor.hasUnsaved ? "Unsaved" : "Saved"}</output>
      {isElsewhere ? <aside>{notes}</aside> : notes}
    </>
  );
}

async function expand(title: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Expand ${title}` }));
}

test("lists the course's notes in the order the server gives", async () => {
  serveNotes([makeNote({ id: "a", title: "Newest" }), makeNote({ id: "b", title: "Oldest" })]);
  renderWithQueryClient(<Panel />);

  const list = await screen.findByRole("list");
  const titles = within(list).getAllByRole("heading").map((heading) => heading.textContent);
  expect(titles).toEqual(["Newest", "Oldest"]);
});

test("opens to the text and actions, and closes them off again", async () => {
  serveNotes([makeNote()]);
  renderWithQueryClient(<Panel />);
  const toggle = await screen.findByRole("button", { name: "Expand Cell energy" });
  const body = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  expect(body).toHaveAttribute("inert");
  expect(screen.queryByRole("button", { name: "Edit Cell energy" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Delete Cell energy" })).not.toBeInTheDocument();

  await userEvent.click(toggle);

  expect(toggle).toHaveAccessibleName("Collapse Cell energy");
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(body).not.toHaveAttribute("inert");
  expect(body).toContainElement(screen.getByRole("link", { name: "[S1] Biology notes.pdf · P2" }));
  expect(screen.getByRole("button", { name: "Edit Cell energy" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Delete Cell energy" })).toBeEnabled();

  await userEvent.click(toggle);

  expect(body).toHaveAttribute("inert");
  expect(screen.queryByRole("button", { name: "Edit Cell energy" })).not.toBeInTheDocument();
});

test("a half-written note survives moving the notes somewhere else", async () => {
  const sent = serveNotes([]);
  renderWithQueryClient(<Panel />);
  await screen.findByText("No notes yet");
  await userEvent.click(screen.getByRole("button", { name: "New note" }));
  const form = screen.getByRole("form", { name: "New note" });
  expect(within(form).getByRole("button", { name: "Save" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Text"), "**Key** idea");

  await userEvent.click(screen.getByRole("button", { name: "Move the notes" }));
  expect(within(screen.getByRole("complementary")).getByLabelText("Text")).toHaveValue("**Key** idea");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Written title" })).toBeInTheDocument();
  expect(sent).toEqual([{ method: "POST", body: { title: "", content: "**Key** idea" } }]);
  expect(screen.getByText("Key").tagName).toBe("STRONG");
  expect(screen.queryByRole("form")).not.toBeInTheDocument();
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
  await userEvent.click(screen.getByRole("button", { name: "New note" }));
  await userEvent.type(screen.getByLabelText("Text"), "Mine");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
  expect(screen.getByLabelText("Text")).toHaveValue("Mine");
});

test("edits the title and text", async () => {
  const sent = serveNotes([makeNote({ content: "Old", citations: [] })]);
  renderWithQueryClient(<Panel />);
  await expand("Cell energy");
  await userEvent.click(screen.getByRole("button", { name: "Edit Cell energy" }));
  expect(screen.getByRole("button", { name: "New note" })).toBeDisabled();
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
  serveNotes([makeNote({ content: "Old", citations: [] })]);
  renderWithQueryClient(<Panel />);
  await expand("Cell energy");
  await userEvent.click(screen.getByRole("button", { name: "Edit Cell energy" }));
  expect(screen.getByRole("status")).toHaveTextContent("Saved");

  await userEvent.type(screen.getByLabelText("Text"), "!");
  expect(screen.getByRole("status")).toHaveTextContent("Unsaved");

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("status")).toHaveTextContent("Saved");
  expect(screen.getByText("Old")).toBeInTheDocument();
});

test("deletes a note after confirming", async () => {
  serveNotes([makeNote()]);
  const onDeleted = vi.fn();
  renderWithQueryClient(<Panel onDeleted={onDeleted} />);

  await expand("Cell energy");
  await userEvent.click(screen.getByRole("button", { name: "Delete Cell energy" }));
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("No notes yet")).toBeInTheDocument();
  await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
});

test("keeps the note when deleting is cancelled", async () => {
  serveNotes([makeNote()]);
  renderWithQueryClient(<Panel />);

  await expand("Cell energy");
  await userEvent.click(screen.getByRole("button", { name: "Delete Cell energy" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Cell energy" })).toBeInTheDocument();
});

test("offers a retry when loading fails", async () => {
  server.use(http.get(`${API_URL}/courses/course-1/notes`, () => new HttpResponse(null, { status: 500 })));
  renderWithQueryClient(<Panel />);
  const retry = await screen.findByRole("button", { name: "Try again" });
  serveNotes([makeNote()]);

  await userEvent.click(retry);

  expect(await screen.findByRole("heading", { name: "Cell energy" })).toBeInTheDocument();
});
