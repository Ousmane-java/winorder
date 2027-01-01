import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/security/headers";

const isDev = process.env.NODE_ENV !== "production";

/**
 * En-têtes de sécurité : voir src/lib/security/headers.ts (chaque choix y est expliqué, et testé par scripts/check-securite.ts).
 */
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // photos : 3 Mo maximum, au-delà de la limite par défaut de 1 Mo. Les fichiers plus lourds vont directement au stockage.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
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
