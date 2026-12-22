"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { ReactNode } from "react";
import { useForm } from "react-hook-form";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useProfile } from "@/features/profile/api/get-profile";

import { ProfileField } from "./profile-field";
import { profileSchema, type ProfileValues } from "./profile-schema";
import { useSaveProfile } from "./use-save-profile";

type AccountDetails = { email: string | null; hasPassword: boolean };

export function ProfileForm({ account }: { account: AccountDetails }) {
  const profileQuery = useProfile();
  if (profileQuery.isPending) {
    return <p className="text-sm text-fg-muted">Loading profile…</p>;
  }
  if (profileQuery.isError) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertDescription>{profileQuery.error.message}</AlertDescription>
      </Alert>
    );
  }

  const savedValues = {
    username: profileQuery.data.username ?? "",
    currentPassword: "",
    password: "",
    confirmPassword: "",
  };
  return <ProfileFields savedValues={savedValues} account={account} />;
}

function ProfileFields({ savedValues, account }: { savedValues: ProfileValues; account: AccountDetails }) {
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: savedValues });
  const saver = useSaveProfile(form);
  const errors = form.formState.errors;
  const isSaving = form.formState.isSubmitting;
  const hasChanges = form.formState.isDirty;

  let saveLabel = "Save";
  if (isSaving) {
    saveLabel = "Saving…";
  }

  function cancel() {
    form.reset();
    saver.clearNotices();
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(saver.save)} className="flex flex-col gap-8">
      <ProfileSection number="01" title="Username">
        <ProfileField
          id="profile-username"
          label="Username"
          autoComplete="username"
          hint="You can sign in with your username or email."
          error={errors.username?.message}
          registration={form.register("username")}
        />
      </ProfileSection>
      <ProfileSection number="02" title="Email">
        <div className="flex flex-col gap-1">
          <Label htmlFor="profile-email" className="text-xs font-medium">
            Email
          </Label>
          <Input
            id="profile-email"
            type="email"
            value={account.email ?? ""}
            aria-describedby="profile-email-message"
            readOnly
          />
          <p id="profile-email-message" className="text-sm text-fg-muted">
            Your email can’t be changed.
          </p>
        </div>
      </ProfileSection>
      {account.hasPassword && (
        <ProfileSection number="03" title="Password">
          <ProfileField
            id="profile-current-password"
            label="Current password"
            type="password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            registration={form.register("currentPassword")}
          />
          <ProfileField
            id="profile-new-password"
            label="New password"
            type="password"
            autoComplete="new-password"
            hint="Leave blank to keep your current password."
            error={errors.password?.message}
            registration={form.register("password")}
          />
          <ProfileField
            id="profile-confirm-password"
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            registration={form.register("confirmPassword")}
          />
        </ProfileSection>
      )}
      {saver.notices.length > 0 && (
        <Alert variant="success">
          {saver.notices.map((notice) => (
            <AlertDescription key={notice}>{notice}</AlertDescription>
          ))}
        </Alert>
      )}
      <div className="flex gap-2 border-t border-line pt-6">
        <Button type="submit" variant="primary" size="sm" disabled={!hasChanges || isSaving}>
          {saveLabel}
        </Button>
        <Button variant="ghost" size="sm" disabled={!hasChanges || isSaving} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ProfileSection({ number, title, children }: { number: string; title: string; children: ReactNode }) {
  const headingId = `profile-${title.toLowerCase()}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 border-t border-line pt-6 first:border-t-0 first:pt-0"
    >
      <h2 id={headingId} className="flex gap-2 text-sm text-fg-muted">
        <span aria-hidden="true" className="tabular-nums">
          {number}
        </span>
        <span className="text-fg-secondary">{title}</span>
      </h2>
      {children}
    </section>
  );
}
