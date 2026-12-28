import { type TabItem, Tabs } from "@/components/ui/tabs";

export type NotesView = "panel" | "faded" | "solid" | "full";

export const NOTES_VIEW_ID = "notes-view";

const views: TabItem<NotesView>[] = [
  { id: "panel", label: "Panel" },
  { id: "faded", label: "Faded" },
  { id: "solid", label: "Solid" },
  { id: "full", label: "Full" },
];

type NotesViewSwitchProps = {
  view: NotesView;
  onChange: (view: NotesView) => void;
};

export function NotesViewSwitch({ view, onChange }: NotesViewSwitchProps) {
  return (
    <Tabs
      variant="segmented"
      isCompact
      label="Notes view"
      idPrefix={NOTES_VIEW_ID}
      tabs={views}
      activeTab={view}
      onChange={onChange}
    />
  );
}

export function notesViewTabId(view: NotesView) {
  return `${NOTES_VIEW_ID}-tab-${view}`;
}
