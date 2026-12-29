import { unstable_rethrow } from "next/navigation";
import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";

import { changePassword } from "@/features/auth/account-actions";
import { useUpdateUsername } from "@/features/profile/api/update-username";
import { actionErrorMessage, errorMessage } from "@/utils/error-message";

import type { ProfileValues } from "./profile-schema";

export function useSaveProfile(form: UseFormReturn<ProfileValues>) {
  const updateUsername = useUpdateUsername({ mutationConfig: { meta: { showsErrorInForm: true } } });
  const [notices, setNotices] = useState<string[]>([]);

  async function save(values: ProfileValues) {
    setNotices([]);
    const savedUsername = form.formState.defaultValues?.username ?? "";
    const outcomes = [await saveUsername(values.username, savedUsername), await savePassword(values)];
    const newNotices = outcomes.filter((outcome): outcome is string => Boolean(outcome));
    setNotices(newNotices);
  }

  async function saveUsername(username: string, savedUsername: string) {
    const isChanged = username !== savedUsername;
    if (!isChanged) {
      return null;
    }
    if (!username) {
      form.setError("username", { message: "Enter a username." });
      return null;
    }
    try {
      await updateUsername.mutateAsync(username);
    } catch (error) {
      form.setError("username", { message: errorMessage(error) });
      return null;
    }
    form.resetField("username", { defaultValue: username });
    return "Username saved.";
  }

  async function savePassword(values: ProfileValues) {
    if (!values.password) {
      return null;
    }
    const result = await requestPasswordChange(values);
    if (result.currentPasswordError) {
      form.setError("currentPassword", { message: result.currentPasswordError });
      return null;
    }
    if (result.error) {
      form.setError("password", { message: result.error });
      return null;
    }
    form.resetField("currentPassword", { defaultValue: "" });
    form.resetField("password", { defaultValue: "" });
    form.resetField("confirmPassword", { defaultValue: "" });
    return result.notice ?? null;
  }

  async function requestPasswordChange({ currentPassword, password, confirmPassword }: ProfileValues) {
    try {
      return await changePassword({ currentPassword, password, confirmPassword });
    } catch (error) {
      unstable_rethrow(error);
      return { error: actionErrorMessage(error) };
    }
  }

  function clearNotices() {
    setNotices([]);
  }

  return { save, notices, clearNotices };
}
