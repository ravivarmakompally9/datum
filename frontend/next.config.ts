import type { NextConfig } from "next";

// The browser only ever talks to this app; requests are forwarded to the
// FastAPI backend, so phones on the same Wi-Fi work without CORS or extra config.
const API_URL = process.env.STRUCTSCAN_API_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_URL}/:path*` },
      { source: "/files/:path*", destination: `${API_URL}/files/:path*` },
    ];
  },
};

export default nextConfig;
