import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    server: { entry: "server" },
  },
  vite: {
    server: {
      proxy: {
        // MegaPay serverless functions (api/payhero/*) run on Vercel.
        // For local payment testing run `vercel dev` (port 3000) alongside vite.
        "/api/payhero": {
          target: "http://localhost:3000",
          changeOrigin: true,
        },
        "/api/hashback": {
          target: "http://localhost:3000",
          changeOrigin: true,
        },
      },
    },
  },
});
