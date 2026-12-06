import path from "node:path";
import type { NextConfig } from "next";
const cloudflare = process.env.GPM_DEPLOY_TARGET === "cloudflare";
const config: NextConfig = {
  turbopack: {},
  env: { GPM_DEPLOY_TARGET: cloudflare ? "cloudflare" : "node" },
  output: cloudflare ? "standalone" : undefined,
  webpack(config, { webpack, isServer }) {
    if (cloudflare && isServer) {
      // Keep the generated PostgreSQL package external so OpenNext selects its
      // workerd export and Wrangler includes its precompiled WebAssembly module.
      config.externals.unshift(
        (
          { request }: { request?: string },
          callback: (error?: Error | null, result?: string) => void,
        ) => {
          if (request === "@prisma/client")
            return callback(null, "commonjs @gpm/prisma-cloudflare");
          callback();
        },
      );
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /^@\/lib\/upload$/,
          path.resolve("src/lib/upload.cloudflare.ts"),
        ),
      );
    }
    return config;
  },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  devIndicators: false,
  images: {
    unoptimized: cloudflare,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;
