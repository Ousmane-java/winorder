import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/security/headers";

const isDev = process.env.NODE_ENV !== "production";

/**
 * En-têtes de sécurité : voir src/lib/security/headers.ts (chaque choix y est expliqué, et testé par scripts/check-securite.ts).
 */
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return buildSecurityHeaders({ isDev, supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "" });
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
