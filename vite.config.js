import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || "local";
const environment = process.env.VERCEL_ENV || (process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_NAME !== "main" ? "preview" : "local");
export default defineConfig({
  plugins: [react()],
  define: {
    __JIB_COMMIT__: JSON.stringify(commit),
    __JIB_ENV__: JSON.stringify(environment)
  },
  server: { host: "0.0.0.0" },
  build: { target: "es2022", sourcemap: false }
});