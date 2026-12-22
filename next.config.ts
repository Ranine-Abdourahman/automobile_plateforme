import type { NextConfig } from "next";
import { API_POLICY } from "./src/core/security/content-security-policy";

/**
 * Security headers. The content security policy of the pages carries a nonce
 * per request: it is set by the proxy (src/proxy.ts), not here. The API routes,
 * where no page runs, get a fixed policy without anything inline.
 */
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The PDF documents (lot 20): pdfkit reads its font files from its own folder at run time, so it is not bundled.
  serverExternalPackages: ["pdfkit"],
  // The Chinese font of the PDF documents, read from its folder at run time too. Any
  // page can issue a document (background work after an action), so every route has it.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/@expo-google-fonts/noto-sans-sc/400Regular/*.ttf", "./node_modules/@expo-google-fonts/noto-sans-sc/700Bold/*.ttf"],
  },
  experimental: {
    // A supporting document of a seller file may weigh up to 10 MB (lot 09), plus the form overhead.
    serverActions: { bodySizeLimit: "11mb" },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Content-Security-Policy", value: API_POLICY }],
      },
    ];
  },
};

export default nextConfig;
