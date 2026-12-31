import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { "/api": "http://localhost:3001" } },
  // Three pages: the app, /privacy/ and /admin/. Visitors of the app load nothing of the admin's.
  build: { rollupOptions: { input: ["index.html", "privacy/index.html", "admin/index.html"] } },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/setupTests.ts",
  },
});
