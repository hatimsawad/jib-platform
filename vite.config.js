import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { host: "0.0.0.0" },
  build: {
    target: "es2022",
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react-vendor",
              test: /node_modules[\\/]react[\\/]/,
              priority: 30
            },
            {
              name: "react-dom-vendor",
              test: /node_modules[\\/]react-dom[\\/]/,
              priority: 29
            },
            {
              name: "supabase-vendor",
              test: /node_modules[\\/]@supabase[\\/]/,
              priority: 20
            },
            {
              name: "icons-vendor",
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 15
            },
            {
              name: "leaflet-vendor",
              test: /node_modules[\\/]leaflet[\\/]/,
              priority: 15
            },
            {
              name: "other-large-vendor",
              test: /node_modules[\\/]/,
              minSize: 100000,
              maxSize: 220000,
              priority: 1
            }
          ]
        }
      }
    }
  }
});
