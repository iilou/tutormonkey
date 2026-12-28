import { useNotesEditor } from "./use-notes-editor";
import { useNotesNavigation } from "./use-notes-navigation";

export type NotesWorkspace = ReturnType<typeof useNotesWorkspace>;

export function useNotesWorkspace(courseId: string) {
  const navigation = useNotesNavigation(courseId);
  const editor = useNotesEditor(courseId, (note) => {
    navigation.setLastMove(null);
    navigation.open(note.id);
  });
  return { editor, navigation };
}
