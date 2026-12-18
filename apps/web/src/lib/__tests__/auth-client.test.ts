const getSession = vi.fn();
const token = vi.fn();

vi.unmock("@/lib/auth-client");
vi.mock("@neon/auth/next", () => ({ createAuthClient: () => ({ getSession, token }) }));

function makeJwt(expiresInSeconds: number) {
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const payload = btoa(JSON.stringify({ exp })).replace(/=+$/, "");
  return `header.${payload}.signature`;
}

function signedInAs(userId: string | null) {
  if (userId === null) {
    getSession.mockResolvedValue({ data: null });
    return;
  }
  getSession.mockResolvedValue({ data: { user: { id: userId } } });
}

async function loadGetAccessToken() {
  vi.resetModules();
  const authClientModule = await import("@/lib/auth-client");
  return authClientModule.getAccessToken;
}

beforeEach(() => {
  getSession.mockReset();
  token.mockReset();
});

test("signed out gives no token", async () => {
  const getAccessToken = await loadGetAccessToken();
  signedInAs(null);

  expect(await getAccessToken()).toBeNull();
  expect(token).not.toHaveBeenCalled();
});

test("reuses a fresh token for the same user", async () => {
  const getAccessToken = await loadGetAccessToken();
  const jwt = makeJwt(900);
  signedInAs("ada");
  token.mockResolvedValue({ data: { token: jwt } });

  expect(await getAccessToken()).toBe(jwt);
  expect(await getAccessToken()).toBe(jwt);
  expect(token).toHaveBeenCalledOnce();
});

test("fetches a new token for a different user", async () => {
  const getAccessToken = await loadGetAccessToken();
  const adaToken = makeJwt(900);
  const graceToken = makeJwt(900);
  signedInAs("ada");
  token.mockResolvedValueOnce({ data: { token: adaToken } });
  await getAccessToken();

  signedInAs("grace");
  token.mockResolvedValueOnce({ data: { token: graceToken } });

  expect(await getAccessToken()).toBe(graceToken);
});

test("fetches a new token when the old one is about to expire", async () => {
  const getAccessToken = await loadGetAccessToken();
  const nearlyExpired = makeJwt(30);
  const fresh = makeJwt(900);
  signedInAs("ada");
  token.mockResolvedValueOnce({ data: { token: nearlyExpired } });
  await getAccessToken();
  token.mockResolvedValueOnce({ data: { token: fresh } });

  expect(await getAccessToken()).toBe(fresh);
});
