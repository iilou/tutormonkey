import type { NextConfig } from "next";

const apiOrigin = URL.parse(process.env.TUTORMONKEY_API_URL ?? "");

if (
  !apiOrigin ||
  !["http:", "https:"].includes(apiOrigin.protocol) ||
  apiOrigin.username ||
  apiOrigin.password ||
  apiOrigin.href !== `${apiOrigin.origin}/`
) {
  throw new Error("Set TUTORMONKEY_API_URL to an HTTP or HTTPS origin in .env.local.");
}

const nextConfig: NextConfig = {};

export default nextConfig;
