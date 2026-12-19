"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { paths } from "@/config/paths";
import { authClient } from "@/lib/auth-client";

export function GoogleSignInButton() {
  const [isPending, setIsPending] = useState(false);
  let label = "Continue with Google";
  if (isPending) {
    label = "Connecting…";
  }

  async function signIn() {
    setIsPending(true);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: paths.library.getHref(),
      errorCallbackURL: paths.signIn.getHref("oauth"),
    });
    if (error) {
      window.location.assign(paths.signIn.getHref("oauth"));
    }
  }

  return (
    <Button type="button" variant="tray" size="lg" disabled={isPending} onClick={signIn} className="w-full">
      {label}
    </Button>
  );
}
