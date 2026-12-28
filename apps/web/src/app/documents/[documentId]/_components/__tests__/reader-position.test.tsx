import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AtReaderPosition, ReaderPositionProvider, useTrackReaderPosition } from "../reader-position";

test("turning a page only re-renders what shows the page", async () => {
  const onWorkspaceRender = vi.fn();
  function Workspace() {
    const { setPage } = useTrackReaderPosition();
    onWorkspaceRender();
    return (
      <>
        <button onClick={() => setPage(7, 600)}>Turn page</button>
        <AtReaderPosition>{({ page, pageCount }) => <p>{`Page ${page} of ${pageCount}`}</p>}</AtReaderPosition>
      </>
    );
  }
  render(
    <ReaderPositionProvider documentId="doc-1">
      <Workspace />
    </ReaderPositionProvider>,
  );
  onWorkspaceRender.mockClear();

  await userEvent.click(screen.getByRole("button", { name: "Turn page" }));

  expect(screen.getByText("Page 7 of 600")).toBeInTheDocument();
  expect(onWorkspaceRender).not.toHaveBeenCalled();
});
