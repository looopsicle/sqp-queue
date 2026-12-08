/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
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
};

export default nextConfig;
