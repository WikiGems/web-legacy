import { defineConfig } from "vite";

const port = process.env.DEMO_PORT ?? "4000";

export default defineConfig({
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${port}`,
        changeOrigin: false,
      },
      "/health": {
        target: `http://127.0.0.1:${port}`,
        changeOrigin: false,
      },
      "/ws": {
        target: `ws://127.0.0.1:${port}`,
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
  },
});
