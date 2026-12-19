import { neonAuth } from "@/lib/neon-auth";

export default neonAuth.middleware({
  loginUrl: "/sign-in",
  publicRoutes: ["/", "/sign-in", "/sign-up", "/forgot-password"],
});

export const config = {
  matcher: ["/", "/sign-in", "/sign-up", "/forgot-password", "/library", "/courses/:path*", "/profile", "/documents/:path*"],
};
