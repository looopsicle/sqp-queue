import type { NextConfig } from "next";

const apiTarget =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:4000";

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "*.lhr.life",
    "*.pinggy.link",
    "*.pinggy.io",
    "*.ngrok-free.app",
    "*.ngrok-free.dev",
    "*.devtunnels.ms",
    "192.168.1.8",
    "192.168.1.*",
    "10.100.1.84",
    "10.100.1.*",
    "10.*.*.*",
    "192.168.*.*",
    "172.*.*.*",
    "localhost",
    "127.0.0.1",
  ],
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
      {
        source: "/api/:path*",
        destination: `${apiTarget.replace(/\/$/, "")}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
