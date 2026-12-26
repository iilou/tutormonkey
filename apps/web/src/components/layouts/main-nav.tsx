import { Tabs } from "@/components/ui/tabs";
import { paths } from "@/config/paths";

const hrefs = {
  library: paths.library.getHref(),
  courses: paths.courses.getHref(),
};

const mainTabs = [
  { id: "library" as const, label: "Library" },
  { id: "courses" as const, label: "Courses" },
];

export function MainNav() {
  return <Tabs variant="nav" label="Main" tabs={mainTabs} hrefs={hrefs} />;
}
