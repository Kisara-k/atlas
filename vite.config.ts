import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Port 1450 keeps the dev server clear of the sibling apps (1420, 1430, 1440).
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1450,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/target/**"] },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
