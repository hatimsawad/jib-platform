import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const branch = process.env.VERCEL_GIT_COMMIT_REF || process.env.CF_PAGES_BRANCH || process.env.GITHUB_REF_NAME || "";
const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || "local";
const environment = process.env.VERCEL_ENV || (branch ? (branch === "main" ? "production" : "preview") : "local");
const galleryScreenshots = process.env.JIB_GALLERY_SCREENSHOTS === "1";
export default defineConfig({
  plugins: [react()],
  define: {
    __JIB_COMMIT__: JSON.stringify(commit),
    __JIB_ENV__: JSON.stringify(environment),
    __JIB_GALLERY_SCREENSHOTS__: JSON.stringify(galleryScreenshots)
  },
  server: { host: "0.0.0.0" },
  build: { target: "es2022", sourcemap: false }
});
