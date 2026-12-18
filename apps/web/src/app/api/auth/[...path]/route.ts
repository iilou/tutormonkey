import { neonAuth } from "@/lib/neon-auth";

export const { GET, POST, PUT, PATCH, DELETE } = neonAuth.handler();
