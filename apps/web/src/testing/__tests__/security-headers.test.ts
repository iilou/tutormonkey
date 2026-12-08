import nextConfig from "../../../next.config";

describe("security headers", () => {
  it("sends the security headers on every page", async () => {
    const rules = await nextConfig.headers!();

    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/:path*");
    const sent = Object.fromEntries(rules[0].headers.map((header) => [header.key, header.value]));
    expect(sent["X-Frame-Options"]).toBe("DENY");
    expect(sent["Content-Security-Policy"]).toBe("frame-ancestors 'none'");
    expect(sent["X-Content-Type-Options"]).toBe("nosniff");
    expect(sent["Strict-Transport-Security"]).toContain("max-age=");
  });
});
