import { type FormEvent, useId, useState } from "react";

import { FormActions } from "@/components/ui/form-actions";
import { FormError } from "@/components/ui/form-error";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import type { Note } from "@/types/api";
import { coverTitle } from "@/utils/cover-title";

import { useLinkPage } from "../api/link-page";
import type { OpenPage } from "./notes-context";

type LinkPageDialogProps = {
  note: Note;
  openPage: OpenPage;
  onClose: () => void;
};

export function LinkPageDialog({ note, openPage, onClose }: LinkPageDialogProps) {
  const fieldId = useId();
  const [page, setPage] = useState(String(openPage.page));
  const linkPage = useLinkPage({ mutationConfig: { onSuccess: onClose, meta: { showsErrorInForm: true } } });
  const { pageCount } = openPage;
  const isNumber = /^[1-9]\d{0,4}$/.test(page.trim());
  const isPage = isNumber && (pageCount === null || Number(page) <= pageCount);
  const range = pageCount === null ? "from 1" : `from 1 to ${pageCount}`;

  function save(event: FormEvent) {
    event.preventDefault();
    linkPage.mutate({ noteId: note.id, documentId: openPage.documentId, page: Number(page) });
  }

  return (
    <Modal open onClose={onClose} title={`Link a page to “${note.title}”`}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <FormField
          id={fieldId}
          label={`${openPage.fileType === "slides" ? "Slide" : "Page"} in ${coverTitle(openPage.documentName)}`}
          inputMode="numeric"
          autoComplete="off"
          value={page}
          disabled={linkPage.isPending}
          hint="Counted from the start of the file, as the reader shows it."
          error={isPage ? undefined : `Enter a number ${range}.`}
          onChange={(event) => setPage(event.target.value)}
        />
        <FormError message={linkPage.error?.message} />
        <FormActions
          submitLabel="Link"
          isSubmitDisabled={!isPage || linkPage.isPending}
          isCancelDisabled={linkPage.isPending}
          onCancel={onClose}
        />
      </form>
    </Modal>
  );
}
