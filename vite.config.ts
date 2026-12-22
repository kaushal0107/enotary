import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  define: {
    "import.meta.env.VITE_DEMO": JSON.stringify(process.env.VITE_DEMO ?? "false"),
  },
  server: {
    port: 5174,
    proxy: { "/api": { target: "http://localhost:4100", changeOrigin: true } },
  },
});
