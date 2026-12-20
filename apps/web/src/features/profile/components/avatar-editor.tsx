"use client";

import { type ChangeEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import { useProfile } from "../api/get-profile";
import { useRemoveAvatar } from "../api/remove-avatar";
import { useUploadAvatar } from "../api/upload-avatar";
import { Avatar } from "./avatar";

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const ACCEPTED_TYPES = "image/png,image/jpeg,image/webp,image/gif";

export function AvatarEditor() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const profileQuery = useProfile();
  const upload = useUploadAvatar({ mutationConfig: { onError: (failure) => setError(failure.message) } });
  const remove = useRemoveAvatar({ mutationConfig: { onError: (failure) => setError(failure.message) } });
  const avatarUrl = profileQuery.data?.avatar_url;
  const isBusy = upload.isPending || remove.isPending;

  let uploadLabel = "Upload picture";
  if (avatarUrl) {
    uploadLabel = "Change picture";
  }
  if (upload.isPending) {
    uploadLabel = "Uploading…";
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setError(null);
    const isTooLarge = file.size > AVATAR_MAX_BYTES;
    if (isTooLarge) {
      setError("Pictures can be at most 2 MB.");
      return;
    }
    upload.mutate(file);
  }

  function removePicture() {
    setError(null);
    remove.mutate();
  }

  return (
    <section aria-labelledby="avatar-heading" className="flex flex-col items-start gap-4">
      <h2 id="avatar-heading" className="sr-only">
        Profile picture
      </h2>
      <Avatar url={avatarUrl} className="size-32 [&_svg]:size-12" />
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a profile picture"
        onChange={chooseFile}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" disabled={isBusy} onClick={() => fileInputRef.current?.click()}>
          {uploadLabel}
        </Button>
        {avatarUrl && (
          <Button size="sm" variant="ghost" disabled={isBusy} onClick={removePicture}>
            Remove
          </Button>
        )}
      </div>
      <p className="text-xs text-fg-muted">PNG, JPEG, WebP or GIF, up to 2 MB.</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
