import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), !process.env.VITEST && tailwindcss()].filter(Boolean),
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.js",
    maxWorkers: 2,
  },
});
