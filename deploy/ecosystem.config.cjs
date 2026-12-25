module.exports = {
  apps: [
    {
      name: "sqp-api",
      cwd: "/var/www/sqp-queue/apps/api",
      script: "dist/server.js",
      node_args: "--max-old-space-size=384",
      max_memory_restart: "450M",
      autorestart: true,
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "4000",
        FRONTEND_URL: "https://sqp.pradita.site",
        COOKIE_SECURE: "true",
      },
    },
    {
      name: "sqp-web",
      cwd: "/var/www/sqp-queue/apps/web/.next/standalone/apps/web",
      script: "server.js",
      node_args: "--max-old-space-size=384",
      max_memory_restart: "450M",
      autorestart: true,
      env: {
        NODE_ENV: "production",
        HOSTNAME: "127.0.0.1",
        PORT: "3000",
        API_INTERNAL_URL: "http://127.0.0.1:4000",
      },
    },
  ],
};
