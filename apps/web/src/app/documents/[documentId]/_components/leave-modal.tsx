import { ConfirmModal } from "@/components/ui/modal";

type LeaveModalProps = {
  isOpen: boolean;
  onStay: () => void;
  onLeave: () => void;
};

export function LeaveModal({ isOpen, onStay, onLeave }: LeaveModalProps) {
  return (
    <ConfirmModal
      open={isOpen}
      title="Discard your changes?"
      message="The annotation you’re writing hasn’t been saved."
      confirmLabel="Discard"
      onCancel={onStay}
      onConfirm={onLeave}
    />
  );
}
