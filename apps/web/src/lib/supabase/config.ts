import "server-only";

function parseOrigin(value: string, name: string) {
  const url = URL.parse(value);
  const local = url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    !url ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.href !== `${url.origin}/`
  ) {
    throw new Error(`${name} must be an HTTPS origin or a local HTTP origin.`);
  }
  return url.origin;
}

export function getAppOrigin() {
  return parseOrigin(process.env.APP_URL?.trim() || "http://localhost:3000", "APP_URL");
}

export function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url && !key) {
    return null;
  }
  if (!url || !key?.startsWith("sb_publishable_")) {
    throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY together.");
  }

  return { url: parseOrigin(url, "SUPABASE_URL"), key };
}
