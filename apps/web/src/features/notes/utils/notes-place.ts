const STORAGE_PREFIX = "tutormonkey:notes-place:";

type NotesPlace = { noteId: string; isReading: boolean };

export function readNotesPlace(courseId: string): NotesPlace | null {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(STORAGE_PREFIX + courseId) ?? "null");
    return isNotesPlace(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function saveNotesPlace(courseId: string, place: NotesPlace) {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + courseId, JSON.stringify(place));
  } catch {
    return;
  }
}

function isNotesPlace(value: unknown): value is NotesPlace {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { noteId, isReading } = value as Partial<NotesPlace>;
  return typeof noteId === "string" && typeof isReading === "boolean";
}
