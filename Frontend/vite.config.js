
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": { target: "http://127.0.0.1:8000", rewrite: path => path.slice(4) } } },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});

