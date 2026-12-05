import type { NextConfig } from "next";

const isStatic = process.env.POSTFRAME_STATIC === "1";
const basePath = process.env.POSTFRAME_BASE_PATH || "";

const nextConfig: NextConfig = {
  // Static demo build: route handlers (route.ts) are excluded by only accepting .tsx pages.
  pageExtensions: isStatic ? ["tsx"] : ["tsx", "ts"],
  output: isStatic ? "export" : process.env.POSTFRAME_STANDALONE === "1" ? "standalone" : undefined,
  basePath: basePath || undefined,
  // The static build drops route.ts files, so their RouteContext types are never generated
  // and tsc would fail on them. `npm run typecheck` (CI) checks the full app instead.
  typescript: { ignoreBuildErrors: isStatic },
  images: { unoptimized: true },
  env: {
    NEXT_PUBLIC_POSTFRAME_STATIC: isStatic ? "1" : "0",
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  serverExternalPackages: ["@resvg/resvg-js", "better-sqlite3", "ffmpeg-static", "satori"],
  // Never ship local runtime data (database, history files) or test output in a build.
  outputFileTracingExcludes: {
    "/**": ["./data/**", "./scratch/**", "./out/**", "./test-results/**"],
  },
  outputFileTracingIncludes: {
    "/api/**": ["./public/fonts/**", "./node_modules/ffmpeg-static/**", "./drizzle/**"],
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
