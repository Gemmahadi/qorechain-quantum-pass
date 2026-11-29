import { defineConfig } from "vite";

export default defineConfig({
  // Single-file-friendly static build; served from any static host.
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
});
