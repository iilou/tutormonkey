import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useState } from "react";

import { ConfirmModal, Modal } from "../modal";

function ConfirmHarness({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Delete document
      </button>
      <ConfirmModal
        open={isOpen}
        title="Delete document?"
        message="This cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          onConfirm();
          setIsOpen(false);
        }}
        onCancel={() => {
          onCancel();
          setIsOpen(false);
        }}
      />
    </>
  );
}

async function openModal() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<ConfirmHarness onConfirm={onConfirm} onCancel={onCancel} />);
  const trigger = screen.getByRole("button", { name: "Delete document" });
  await userEvent.click(trigger);
  return { onConfirm, onCancel, trigger };
}

test("opens with its title and message", async () => {
  await openModal();

  expect(screen.getByRole("dialog", { name: "Delete document?" })).toBeInTheDocument();
  expect(screen.getByText("This cannot be undone.")).toBeInTheDocument();
});

test("confirm calls back and closes", async () => {
  const { onConfirm, onCancel } = await openModal();

  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  expect(onConfirm).toHaveBeenCalledOnce();
  expect(onCancel).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("escape closes and calls onCancel", async () => {
  const { onCancel } = await openModal();

  await userEvent.keyboard("{Escape}");

  expect(onCancel).toHaveBeenCalledOnce();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("the cancel event closes and calls onCancel", async () => {
  const { onCancel } = await openModal();

  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));

  expect(onCancel).toHaveBeenCalledOnce();
});

test("stays open when mounted open in strict mode", () => {
  const closeLater = vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function close(this: HTMLDialogElement) {
    const wasOpen = this.hasAttribute("open");
    this.removeAttribute("open");
    if (wasOpen) {
      setTimeout(() => this.dispatchEvent(new Event("close")));
    }
  });
  vi.useFakeTimers();
  onTestFinished(() => {
    closeLater.mockRestore();
    vi.useRealTimers();
  });
  const onClose = vi.fn();

  render(
    <StrictMode>
      <Modal open onClose={onClose} title="Rename document">
        Body
      </Modal>
    </StrictMode>,
  );
  act(() => vi.runAllTimers());

  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: "Rename document" })).toBeInTheDocument();
});

test("focus returns to the trigger after closing", async () => {
  const { trigger } = await openModal();

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(trigger).toHaveFocus();
});
