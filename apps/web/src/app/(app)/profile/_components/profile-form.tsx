"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { FormActions } from "@/components/ui/form-actions";
import { FormField } from "@/components/ui/form-field";
import { LoadError } from "@/components/ui/load-error";
import { SectionCard } from "@/components/ui/section-card";
import { useProfile } from "@/features/profile/api/get-profile";
import { AvatarEditor } from "@/features/profile/components/avatar-editor";

import { profileSchema, type ProfileValues } from "./profile-schema";
import { useSaveProfile } from "./use-save-profile";

type AccountDetails = { email: string | null; hasPassword: boolean };

export function ProfileForm({ account }: { account: AccountDetails }) {
  const profileQuery = useProfile();
  const hasProfile = profileQuery.data !== undefined;
  if (profileQuery.isError && !hasProfile) {
    return <LoadError message="Couldn’t load your profile." onRetry={profileQuery.refetch} />;
  }

  const savedValues = {
    username: profileQuery.data?.username ?? "",
    currentPassword: "",
    password: "",
    confirmPassword: "",
  };
  return (
    <fieldset disabled={profileQuery.isPending} aria-busy={profileQuery.isPending} className="contents">
      <ProfileFields key={String(hasProfile)} savedValues={savedValues} account={account} />
    </fieldset>
  );
}

function ProfileFields({ savedValues, account }: { savedValues: ProfileValues; account: AccountDetails }) {
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: savedValues });
  const saver = useSaveProfile(form);
  const errors = form.formState.errors;
  const isSaving = form.formState.isSubmitting;
  const hasChanges = form.formState.isDirty;
  const isLocked = !hasChanges || isSaving;

  let saveLabel = "Save";
  if (isSaving) {
    saveLabel = "Saving…";
  }

  function cancel() {
    form.reset();
    saver.clearNotices();
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(saver.save)} className="flex flex-col gap-4">
      <SectionCard title="Account">
        <div className="grid gap-6 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-8">
          <AvatarEditor />
          <div className="flex min-w-0 flex-col gap-4">
            <FormField
              id="profile-username"
              label="Username"
              autoComplete="username"
              hint="You can sign in with your username or email."
              error={errors.username?.message}
              {...form.register("username")}
            />
            <FormField
              id="profile-email"
              label="Email"
              type="email"
              hint="Your email can’t be changed."
              value={account.email ?? ""}
              readOnly
            />
          </div>
        </div>
      </SectionCard>
      {account.hasPassword && (
        <SectionCard title="Password">
          <FormField
            id="profile-current-password"
            label="Current password"
            type="password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...form.register("currentPassword")}
          />
          <FormField
            id="profile-new-password"
            label="New password"
            type="password"
            autoComplete="new-password"
            hint="Leave blank to keep your current password."
            error={errors.password?.message}
            {...form.register("password")}
          />
          <FormField
            id="profile-confirm-password"
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...form.register("confirmPassword")}
          />
        </SectionCard>
      )}
      {saver.notices.length > 0 && (
        <Alert variant="success">
          {saver.notices.map((notice) => (
            <AlertDescription key={notice}>{notice}</AlertDescription>
          ))}
        </Alert>
      )}
      <FormActions submitLabel={saveLabel} isSubmitDisabled={isLocked} isCancelDisabled={isLocked} onCancel={cancel} />
    </form>
  );
}
