import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";

import { changeEmail, changePassword } from "@/features/auth/account-actions";
import { useUpdateUsername } from "@/features/profile/api/update-username";

import type { ProfileValues } from "./profile-schema";

export function useSaveProfile(form: UseFormReturn<ProfileValues>) {
  const updateUsername = useUpdateUsername();
  const [notices, setNotices] = useState<string[]>([]);

  async function save(values: ProfileValues) {
    setNotices([]);
    const savedUsername = form.formState.defaultValues?.username ?? "";
    const savedEmail = form.formState.defaultValues?.email ?? "";
    const outcomes = [
      await saveUsername(values.username, savedUsername),
      await saveEmail(values.email, savedEmail),
      await savePassword(values),
    ];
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
      form.setError("username", { message: messageOf(error) });
      return null;
    }
    form.resetField("username", { defaultValue: username });
    return "Username saved.";
  }

  async function saveEmail(email: string, savedEmail: string) {
    const isChanged = email.toLowerCase() !== savedEmail.toLowerCase();
    if (!isChanged) {
      form.resetField("email", { defaultValue: savedEmail });
      return null;
    }
    const result = await changeEmail({ email });
    if (result.error) {
      form.setError("email", { message: result.error });
      return null;
    }
    form.resetField("email", { defaultValue: savedEmail });
    return result.notice ?? null;
  }

  async function savePassword(values: ProfileValues) {
    if (!values.password) {
      return null;
    }
    const result = await changePassword({ password: values.password, confirmPassword: values.confirmPassword });
    if (result.error) {
      form.setError("password", { message: result.error });
      return null;
    }
    form.resetField("password", { defaultValue: "" });
    form.resetField("confirmPassword", { defaultValue: "" });
    return result.notice ?? null;
  }

  function clearNotices() {
    setNotices([]);
  }

  return { save, notices, clearNotices };
}

function messageOf(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }
  return "Something went wrong. Try again.";
}
