import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { TabPanel, Tabs } from "../tabs";

const navigation = vi.hoisted(() => ({ pathname: "/library" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

afterEach(() => {
  navigation.pathname = "/library";
});

const tabs = [
  { id: "chat", label: "Chat" },
  { id: "notes", label: "Notes" },
  { id: "quizzes", label: "Quizzes" },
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

test("clicking a tab selects it and shows its panel", async () => {
  render(<TabsHarness />);

  await userEvent.click(screen.getByRole("tab", { name: "Notes" }));

  expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "Notes" })).toHaveTextContent("Notes panel");
});

test("arrow keys do not switch tabs", async () => {
  render(<TabsHarness />);
  await userEvent.click(screen.getByRole("tab", { name: "Chat" }));

  await userEvent.keyboard("{ArrowRight}");

  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
});

test("every tab is reachable with the tab key", async () => {
  render(<TabsHarness />);

  await userEvent.tab();
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveFocus();
  await userEvent.tab();
  expect(screen.getByRole("tab", { name: "Notes" })).toHaveFocus();
  await userEvent.tab();
  expect(screen.getByRole("tab", { name: "Quizzes" })).toHaveFocus();
});

const workspaceTabs = [
  { id: "library" as const, label: "Library" },
  { id: "courses" as const, label: "Courses" },
];

const workspaceHrefs = { library: "/library", courses: "/courses" };

test("link tabs are page links in a nav, and the current page is marked", () => {
  render(<Tabs label="Workspace" tabs={workspaceTabs} hrefs={workspaceHrefs} />);

  const nav = screen.getByRole("navigation", { name: "Workspace" });
  expect(nav).toBeInTheDocument();
  expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
  expect(screen.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Courses" })).not.toHaveAttribute("aria-current");
});

test("link tabs keep the panel tabs' numbered labels", () => {
  render(<Tabs label="Workspace" tabs={workspaceTabs} hrefs={workspaceHrefs} />);

  expect(screen.getByRole("link", { name: "Courses" })).toHaveTextContent("02Courses");
});

function SegmentedHarness({ isCompact }: { isCompact?: boolean }) {
  const [activeTab, setActiveTab] = useState<"shelf" | "stacks">("shelf");
  const viewTabs = [
    { id: "shelf" as const, label: "shelf" },
    { id: "stacks" as const, label: "stacks" },
  ];
  return (
    <Tabs
      variant="segmented"
      isCompact={isCompact}
      label="Library view"
      idPrefix="view"
      tabs={viewTabs}
      activeTab={activeTab}
      onChange={setActiveTab}
    />
  );
}

test("segmented tabs show no numbers and mark the selected tab", async () => {
  render(<SegmentedHarness />);

  expect(screen.getByRole("tab", { name: "shelf" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByText("01")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "stacks" }));
  expect(screen.getByRole("tab", { name: "stacks" })).toHaveAttribute("aria-selected", "true");
});

test("segmented tabs stay within a narrow screen", () => {
  render(<SegmentedHarness />);

  expect(screen.getByRole("tablist")).toHaveClass("max-w-full");
  expect(screen.getByRole("tab", { name: "shelf" })).toHaveClass("min-w-0");
});

test("compact segmented tabs keep the small text the reader panels need", () => {
  render(<SegmentedHarness isCompact />);

  const tab = screen.getByRole("tab", { name: "shelf" });
  expect(tab).toHaveClass("text-xs");
  expect(tab).not.toHaveClass("text-md");
});

test("nav tabs use the same small text at every width", () => {
  render(<Tabs variant="nav" label="Workspace" tabs={workspaceTabs} hrefs={workspaceHrefs} />);

  const link = screen.getByRole("link", { name: "Library" });
  expect(link).toHaveClass("text-sm");
  expect(link).not.toHaveClass("sm:text-md");
});

test("nav tabs mark the section of a nested page as current", () => {
  navigation.pathname = "/courses/42";
  render(<Tabs variant="nav" label="Workspace" tabs={workspaceTabs} hrefs={workspaceHrefs} />);

  expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Library" })).not.toHaveAttribute("aria-current");
});

test("panel-style link tabs only mark an exact page match", () => {
  navigation.pathname = "/courses/42";
  render(<Tabs label="Workspace" tabs={workspaceTabs} hrefs={workspaceHrefs} />);

  expect(screen.getByRole("link", { name: "Courses" })).not.toHaveAttribute("aria-current");
});
