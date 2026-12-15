import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Profile } from "@/types/api";

import { getProfileQueryOptions } from "./get-profile";

type AvatarUpload = {
  upload_id: string;
  upload_url: string;
  headers: Record<string, string>;
};

export async function uploadAvatar(file: File): Promise<Profile> {
  const upload = await api.post<AvatarUpload>("/profile/avatar/uploads", { file_size: file.size });
  await sendFileToStorage(upload, file);
  return api.put("/profile/avatar", { upload_id: upload.upload_id });
}

async function sendFileToStorage(upload: AvatarUpload, file: File) {
  let response: Response;
  try {
    response = await fetch(upload.upload_url, { method: "PUT", headers: upload.headers, body: file });
  } catch {
    throw new Error("The upload was interrupted. Try again.");
  }
  if (!response.ok) {
    throw new Error("The upload was interrupted. Try again.");
  }
}

type UseUploadAvatarOptions = {
  mutationConfig?: MutationConfig<typeof uploadAvatar>;
};

export function useUploadAvatar({ mutationConfig }: UseUploadAvatarOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.setQueryData(getProfileQueryOptions().queryKey, args[0]);
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: uploadAvatar,
  });
}
