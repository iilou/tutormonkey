"use client";

import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useId, useRef } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

export function Modal({ open, onClose, title, children, footer, className }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const shouldNotifyClose = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) {
      return;
    }
    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialog.showModal();
    shouldNotifyClose.current = true;
    return () => {
      shouldNotifyClose.current = false;
      if (dialog.open) {
        dialog.close();
      }
      previouslyFocused?.focus();
    };
  }, [open]);

  function handleClose() {
    const isReopened = dialogRef.current?.open === true;
    const isStaleEvent = !shouldNotifyClose.current || isReopened;
    if (isStaleEvent) {
      return;
    }
    shouldNotifyClose.current = false;
    onClose();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function closeOnEscape(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    closeDialog();
  }

  function closeOnBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    const isBackdrop = event.target === dialogRef.current;
    if (isBackdrop) {
      closeDialog();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      onCancel={(event) => {
        event.preventDefault();
        closeDialog();
      }}
      onKeyDown={closeOnEscape}
      onClick={closeOnBackdropClick}
      className={cn(
        "m-auto w-[calc(100%-2rem)] max-w-md rounded-floating border border-line-strong bg-surface-elevated p-0",
        "text-fg-secondary shadow-floating backdrop:bg-canvas/70",
        className,
      )}
    >
      <div className="flex flex-col gap-4 px-6 py-5">
        <h2 id={titleId} className="text-base font-medium tracking-[-0.01em] text-fg">
          {title}
        </h2>
        <div className="text-sm leading-relaxed">{children}</div>
        {footer && <div className="flex justify-end gap-2">{footer}</div>}
      </div>
    </dialog>
  );
}

type ConfirmModalProps = {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  isPending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  isPending = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" disabled={isPending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {message}
    </Modal>
  );
}
