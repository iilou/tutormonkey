import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { FilterChips } from "../filter-chips";

function ChipsHarness({ onTypeChange }: { onTypeChange?: (value: string | null) => void }) {
  const [fileType, setFileType] = useState<string | null>(null);
  function selectType(value: string | null) {
    setFileType(value);
    onTypeChange?.(value);
  }
  return (
    <FilterChips
      label="Filter documents"
      groups={[
        {
          id: "type",
          label: "File type",
          selected: fileType,
          onSelect: selectType,
          chips: [
            { id: "pdf", label: "PDF" },
            { id: "slides", label: "Slides" },
          ],
        },
        { id: "course", label: "Course", selected: null, onSelect: () => {}, chips: [] },
      ]}
    />
  );
}

test("shows each group with its label and chips, without counts", () => {
  render(<ChipsHarness />);

  const typeGroup = screen.getByRole("group", { name: "File type" });
  expect(within(typeGroup).getByRole("button", { name: "PDF" })).toHaveAttribute("aria-pressed", "false");
  expect(within(typeGroup).getByRole("button", { name: "Slides" })).toBeInTheDocument();
});

test("hides a group with no chips", () => {
  render(<ChipsHarness />);

  expect(screen.queryByRole("group", { name: "Course" })).not.toBeInTheDocument();
});

test("pressing a chip selects it, pressing it again clears the filter", async () => {
  const onTypeChange = vi.fn();
  render(<ChipsHarness onTypeChange={onTypeChange} />);
  const pdfChip = screen.getByRole("button", { name: "PDF" });

  await userEvent.click(pdfChip);
  expect(pdfChip).toHaveAttribute("aria-pressed", "true");
  expect(onTypeChange).toHaveBeenLastCalledWith("pdf");

  await userEvent.click(pdfChip);
  expect(pdfChip).toHaveAttribute("aria-pressed", "false");
  expect(onTypeChange).toHaveBeenLastCalledWith(null);
});

test("a row wider than the screen scrolls and keeps every chip at full width", () => {
  render(<ChipsHarness />);

  const row = screen.getByRole("group", { name: "Filter documents" });
  expect(row).toHaveClass("overflow-x-auto");
  expect(row).toHaveClass("[mask-image:linear-gradient(to_left,transparent,black_2rem)]", "pr-8", "scroll-pr-8");
  for (const chip of screen.getAllByRole("button")) {
    expect(chip).toHaveClass("shrink-0");
  }
});

test("choosing another chip in the group moves the selection", async () => {
  render(<ChipsHarness />);

  await userEvent.click(screen.getByRole("button", { name: "PDF" }));
  await userEvent.click(screen.getByRole("button", { name: "Slides" }));

  expect(screen.getByRole("button", { name: "PDF" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Slides" })).toHaveAttribute("aria-pressed", "true");
});
