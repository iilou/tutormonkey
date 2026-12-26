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
            { id: "pdf", label: "PDF", count: 4 },
            { id: "slides", label: "Slides", count: 2 },
          ],
        },
        { id: "course", label: "Course", selected: null, onSelect: () => {}, chips: [] },
      ]}
    />
  );
}

test("shows each group with its label and chip counts", () => {
  render(<ChipsHarness />);

  const typeGroup = screen.getByRole("group", { name: "File type" });
  expect(within(typeGroup).getByRole("button", { name: "PDF 4" })).toHaveAttribute("aria-pressed", "false");
  expect(within(typeGroup).getByRole("button", { name: "Slides 2" })).toBeInTheDocument();
});

test("hides a group with no chips", () => {
  render(<ChipsHarness />);

  expect(screen.queryByRole("group", { name: "Course" })).not.toBeInTheDocument();
});

test("pressing a chip selects it, pressing it again clears the filter", async () => {
  const onTypeChange = vi.fn();
  render(<ChipsHarness onTypeChange={onTypeChange} />);
  const pdfChip = screen.getByRole("button", { name: "PDF 4" });

  await userEvent.click(pdfChip);
  expect(pdfChip).toHaveAttribute("aria-pressed", "true");
  expect(onTypeChange).toHaveBeenLastCalledWith("pdf");

  await userEvent.click(pdfChip);
  expect(pdfChip).toHaveAttribute("aria-pressed", "false");
  expect(onTypeChange).toHaveBeenLastCalledWith(null);
});

test("a row wider than the screen scrolls and keeps every chip at full width", () => {
  render(<ChipsHarness />);

  expect(screen.getByRole("group", { name: "Filter documents" })).toHaveClass("overflow-x-auto");
  for (const chip of screen.getAllByRole("button")) {
    expect(chip).toHaveClass("shrink-0");
  }
});

test("choosing another chip in the group moves the selection", async () => {
  render(<ChipsHarness />);

  await userEvent.click(screen.getByRole("button", { name: "PDF 4" }));
  await userEvent.click(screen.getByRole("button", { name: "Slides 2" }));

  expect(screen.getByRole("button", { name: "PDF 4" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Slides 2" })).toHaveAttribute("aria-pressed", "true");
});
