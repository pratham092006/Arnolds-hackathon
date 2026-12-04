import type { NextConfig } from "next";

// Apply shared security headers and optionally proxy the local API for phones.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
];

const apiProxy = process.env.API_PROXY_TARGET?.replace(/\/$/, "");

const nextConfig: NextConfig = {
  devIndicators: false,
  // The /backend proxy gives up after 30 s by default; Whisper on a laptop can take longer.
  experimental: { proxyTimeout: 90_000 },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  ...(apiProxy && {
    async rewrites() {
      return [{ source: "/backend/:path*", destination: `${apiProxy}/:path*` }];
    },
  }),
};

export default nextConfig;
