import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { TabPanel, Tabs } from "../tabs";

const tabs = [
  { id: "chat", label: "Chat" },
  { id: "annotations", label: "Annotations" },
  { id: "notes", label: "Notes" },
] as const;

type TabId = (typeof tabs)[number]["id"];

function TabsHarness() {
  const [activeTab, setActiveTab] = useState<TabId>("chat");
  return (
    <>
      <Tabs label="Document tools" idPrefix="test" tabs={[...tabs]} activeTab={activeTab} onChange={setActiveTab} />
      {tabs.map((tab) => (
        <TabPanel key={tab.id} idPrefix="test" tab={tab.id} activeTab={activeTab}>
          {tab.label} panel
        </TabPanel>
      ))}
    </>
  );
}

test("shows numbered tabs and selects the first", () => {
  render(<TabsHarness />);

  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "Chat" })).toHaveTextContent("Chat panel");
});

test("arrow keys move and wrap between tabs", async () => {
  render(<TabsHarness />);
  await userEvent.click(screen.getByRole("tab", { name: "Chat" }));

  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByRole("tab", { name: "Annotations" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: "Annotations" })).toHaveFocus();

  await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
  expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
});

test("home and end jump to the first and last tab", async () => {
  render(<TabsHarness />);
  await userEvent.click(screen.getByRole("tab", { name: "Chat" }));

  await userEvent.keyboard("{End}");
  expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");

  await userEvent.keyboard("{Home}");
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "false");
});
