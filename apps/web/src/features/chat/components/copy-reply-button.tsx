"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

import { IconButton } from "@/components/ui/button";
import { notifyError } from "@/lib/notifications";
import type { Message } from "@/types/api";

import { copyReply } from "../utils/copy-reply";

const SHOWN_AS_COPIED_MS = 2000;

type CopyReplyButtonProps = {
  message: Message;
  documentId: string;
};

export function CopyReplyButton({ message, documentId }: CopyReplyButtonProps) {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) {
      return;
    }
    const timer = setTimeout(() => setIsCopied(false), SHOWN_AS_COPIED_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);

  async function copy() {
    try {
      await copyReply(message, documentId);
      setIsCopied(true);
    } catch {
      notifyError("Couldn’t copy the reply. Select the text and copy it instead.");
    }
  }

  let label = "Copy";
  if (isCopied) {
    label = "Copied";
  }
  return (
    <IconButton label={label} size="sm" onClick={copy}>
      {isCopied && <Check className="text-fg" />}
      {!isCopied && <Copy />}
    </IconButton>
  );
}
