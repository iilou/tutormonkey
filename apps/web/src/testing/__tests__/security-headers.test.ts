import nextConfig from "../../../next.config";

describe("security headers", () => {
  it("sends the security headers on every page", async () => {
    const rules = await nextConfig.headers!();

    expect(rules[0].source).toBe("/:path*");
    const sent = Object.fromEntries(rules[0].headers.map((header) => [header.key, header.value]));
    expect(sent["X-Frame-Options"]).toBe("DENY");
    expect(sent["Content-Security-Policy"]).toBe("frame-ancestors 'none'");
    expect(sent["X-Content-Type-Options"]).toBe("nosniff");
    expect(sent["Strict-Transport-Security"]).toContain("max-age=");
  });

  it("no other rule changes a security header", async () => {
    const [everyPage, ...otherRules] = await nextConfig.headers!();
    const securityKeys = everyPage.headers.map((header) => header.key);

    const changedKeys = otherRules.flatMap((rule) => rule.headers.map((header) => header.key));

    expect(changedKeys.filter((key) => securityKeys.includes(key))).toEqual([]);
  });
});
