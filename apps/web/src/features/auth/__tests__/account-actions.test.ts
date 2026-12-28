import { neonAuth } from "@/lib/neon-auth";

import { changePassword } from "../account-actions";

vi.mock("@/lib/auth", () => ({ requireSignedIn: vi.fn() }));
vi.mock("@/lib/neon-auth", () => ({ neonAuth: { changePassword: vi.fn(), revokeOtherSessions: vi.fn() } }));

const savePassword = vi.mocked(neonAuth.changePassword as (input: unknown) => Promise<unknown>);
const signOutOthers = vi.mocked(neonAuth.revokeOtherSessions as () => Promise<unknown>);
const input = { currentPassword: "old horse", password: "correct horse", confirmPassword: "correct horse" };

beforeEach(() => {
  savePassword.mockReset().mockResolvedValue({ error: null });
  signOutOthers.mockReset().mockResolvedValue({ error: null });
});

test("changing a password signs out the other devices and keeps this session", async () => {
  const result = await changePassword(input);

  expect(savePassword).toHaveBeenCalledWith({
    currentPassword: "old horse",
    newPassword: "correct horse",
    revokeOtherSessions: false,
  });
  expect(signOutOthers).toHaveBeenCalledOnce();
  expect(result).toEqual({ notice: "Password updated. Your other devices were signed out." });
});

test("a wrong current password signs nobody out", async () => {
  savePassword.mockResolvedValue({ error: { code: "invalid_credentials" } });

  expect(await changePassword(input)).toEqual({ currentPasswordError: "Your current password is wrong." });
  expect(signOutOthers).not.toHaveBeenCalled();
});

test("says so when the other devices couldn't be signed out", async () => {
  signOutOthers.mockResolvedValue({ error: { code: "network_error" } });

  expect(await changePassword(input)).toEqual({
    notice: "Password updated, but your other devices are still signed in.",
  });
});
