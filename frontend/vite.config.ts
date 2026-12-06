import path from "node:path"
import cascadeLayers from "@csstools/postcss-cascade-layers"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { Features } from "lightningcss"
import { defineConfig } from "vitest/config"
import { CHROMIUM_WEBOS_MIN, compatWebOsCssPlugin } from "./css-compat"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  css: {
    postcss: {
      plugins: [cascadeLayers(), compatWebOsCssPlugin()],
    },
    lightningcss: {
      targets: {
        chrome: CHROMIUM_WEBOS_MIN,
      },
      include: Features.LogicalProperties,
    },
  },
  build: {
    cssMinify: "lightningcss",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test-setup.ts",
  },
})
