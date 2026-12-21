import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // Tailwind only builds the stylesheets that import it: the panel's.
  plugins: [tailwindcss(), reactRouter()],
  server: {
    proxy: { "/api": "http://localhost:3001" },
  },
  build: {
    // Images live in /assets, with their own cache rule.
    assetsDir: "static",
    // The minifier rewrites max-width queries to a syntax older Safari ignores.
    cssMinify: false,
    // Phones that open the QR codes today keep working.
    target: ["es2021", "safari15"],
  },
});
