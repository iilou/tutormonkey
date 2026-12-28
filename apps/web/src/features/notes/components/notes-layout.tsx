import { useNotesContext } from "./notes-context";
import { NotesDocument } from "./notes-document";
import { NotesOutline } from "./notes-outline";

export function NotesLayout() {
  const { isSplit, navigation, rows } = useNotesContext();

  if (isSplit) {
    return (
      <div className="flex h-full min-h-0">
        <div className="w-72 shrink-0 border-r border-line">
          <NotesOutline />
        </div>
        <div className="min-w-0 flex-1">
          <NotesDocument />
        </div>
      </div>
    );
  }
  if (navigation.isReading || rows.length === 0) {
    return <NotesDocument />;
  }
  return <NotesOutline />;
}
