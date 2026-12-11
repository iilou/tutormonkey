"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil } from "lucide-react";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { Button, IconButton } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import type { DocumentMetadata } from "@/types/api";

import { type DocumentNameInput, documentNameSchema, useRenameDocument } from "../api/rename-document";

export function RenameDocumentButton({ document }: { document: DocumentMetadata }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <IconButton label={`Rename ${document.display_name}`} size="sm" onClick={() => setIsOpen(true)}>
        <Pencil />
      </IconButton>
      {isOpen && <RenameDocumentModal document={document} onClose={() => setIsOpen(false)} />}
    </>
  );
}

function RenameDocumentModal({ document, onClose }: { document: DocumentMetadata; onClose: () => void }) {
  const formId = useId();
  const inputId = useId();
  const form = useForm<DocumentNameInput>({
    resolver: zodResolver(documentNameSchema),
    defaultValues: { display_name: document.display_name },
  });
  const renameDocument = useRenameDocument({ mutationConfig: { onSuccess: onClose } });
  const nameError = form.formState.errors.display_name?.message;

  function save(data: DocumentNameInput) {
    renameDocument.mutate({ documentId: document.id, data });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Rename document"
      footer={
        <>
          <Button variant="secondary" size="sm" disabled={renameDocument.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" size="sm" disabled={renameDocument.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={form.handleSubmit(save)} className="flex flex-col gap-2">
        <Label htmlFor={inputId} className="sr-only">
          Name
        </Label>
        <Input
          id={inputId}
          variant="underline"
          glyph="#"
          placeholder="Document name"
          disabled={renameDocument.isPending}
          onFocus={(event) => event.currentTarget.select()}
          {...form.register("display_name")}
        />
        {nameError && <p className="text-danger">{nameError}</p>}
        {renameDocument.error && (
          <p role="alert" className="text-danger">
            {renameDocument.error.message}
          </p>
        )}
      </form>
    </Modal>
  );
}
