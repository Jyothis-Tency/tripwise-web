import path from "path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const BACKEND = process.env.VITE_PROXY_TARGET ?? "http://localhost:3000";

export default defineConfig(({ command }) => ({
  // Dev-only: lets the environment indicator know where API calls are proxied. Not embedded in production builds.
  define: { __API_PROXY_TARGET__: JSON.stringify(command === "serve" ? BACKEND : "") },
  base: process.env.VITE_BASE_URL ?? "/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    host: true,
    // Cloudflare quick tunnels use random *.trycloudflare.com hosts
    allowedHosts: true,
    // Same-origin API via tunnel: phone → cloudflare → vite → backend
    proxy: {
      "/auth": { target: BACKEND, changeOrigin: true },
      "/owners": { target: BACKEND, changeOrigin: true },
      // Use trailing slash so SPA route /guest-bulk/:token is NOT proxied.
      // API paths are /guest/bulk/:token.
      "/guest/": { target: BACKEND, changeOrigin: true },
      // Do NOT proxy "/drivers" — that is the owner SPA route (/drivers).
      // Owner APIs live under /owners/drivers; driver-app APIs are unused here.
      "/admin": {
        target: BACKEND,
        changeOrigin: true,
        // Full-page navigations (e.g. Google OAuth redirect back to /admin/backup,
        // or a browser refresh on /admin/owners) must get the SPA, not the API.
        bypass: (req) =>
          req.headers.accept?.includes("text/html") ? "/index.html" : undefined,
      },
      // Realtime backup events (WebSocket)
      "/ws": { target: BACKEND, changeOrigin: true, ws: true },
      "/health": { target: BACKEND, changeOrigin: true },
    },
  },
}));
