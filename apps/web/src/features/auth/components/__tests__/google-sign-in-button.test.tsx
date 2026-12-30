import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { authClient } from "@/lib/auth-client";

import { GoogleSignInButton } from "../google-sign-in-button";

const signIn = vi.mocked(authClient.signIn.social as (input: unknown) => Promise<unknown>);
const assign = vi.fn();

beforeEach(() => {
  signIn.mockReset();
  assign.mockReset();
  vi.stubGlobal("location", { assign });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function clickGoogle() {
  render(<GoogleSignInButton />);
  await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
}

test("a sign-in that throws opens the sign-in page with its error", async () => {
  signIn.mockRejectedValue(new Error("OAuth provider not supported"));

  await clickGoogle();

  expect(assign.mock.calls).toEqual([["/sign-in?error=oauth"]]);
});

test("a sign-in that answers with an error opens the sign-in page with its error", async () => {
  signIn.mockResolvedValue({ error: { code: "network_error" } });

  await clickGoogle();

  expect(assign.mock.calls).toEqual([["/sign-in?error=oauth"]]);
});

test("a sign-in that starts keeps the button waiting for Google", async () => {
  signIn.mockResolvedValue({ error: null });

  await clickGoogle();

  expect(screen.getByRole("button", { name: "Connecting…" })).toBeDisabled();
  expect(assign).not.toHaveBeenCalled();
});
