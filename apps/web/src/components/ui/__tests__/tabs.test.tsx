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

test("clicking a tab selects it and shows its panel", async () => {
  render(<TabsHarness />);

  await userEvent.click(screen.getByRole("tab", { name: "Annotations" }));

  expect(screen.getByRole("tab", { name: "Annotations" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "Annotations" })).toHaveTextContent("Annotations panel");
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
  expect(screen.getByRole("tab", { name: "Annotations" })).toHaveFocus();
  await userEvent.tab();
  expect(screen.getByRole("tab", { name: "Notes" })).toHaveFocus();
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

test("vertical tabs stack instead of sharing the row", () => {
  render(
    <Tabs label="Workspace" orientation="vertical" tabs={workspaceTabs} hrefs={workspaceHrefs} />,
  );

  expect(screen.getByRole("navigation", { name: "Workspace" })).toHaveClass("flex-col");
  expect(screen.getByRole("link", { name: "Library" })).not.toHaveClass("flex-1");
});

function SegmentedHarness() {
  const [activeTab, setActiveTab] = useState<"shelf" | "stacks">("shelf");
  const viewTabs = [
    { id: "shelf" as const, label: "shelf" },
    { id: "stacks" as const, label: "stacks" },
  ];
  return (
    <Tabs
      variant="segmented"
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

test("segmented tabs draw one shared thumb behind the selected tab", async () => {
  render(<SegmentedHarness />);

  expect(screen.getAllByTestId("tab-thumb")).toHaveLength(1);
  await userEvent.click(screen.getByRole("tab", { name: "stacks" }));
  expect(screen.getAllByTestId("tab-thumb")).toHaveLength(1);
});

test("a split tab starts a new group after a divider", () => {
  const splitTabs = [
    { id: "shelf" as const, label: "Shelf" },
    { id: "loose" as const, label: "Loose", isSplit: true },
  ];
  render(
    <Tabs
      variant="segmented"
      label="Library view"
      idPrefix="split"
      tabs={splitTabs}
      activeTab="shelf"
      onChange={() => {}}
    />,
  );

  const divider = screen.getByRole("tab", { name: "Loose" }).previousElementSibling;
  expect(divider).toHaveAttribute("aria-hidden", "true");
  expect(divider).toHaveClass("w-px");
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
