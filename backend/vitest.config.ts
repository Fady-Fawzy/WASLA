import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Load backend/.env so TEST_DATABASE_URL enables the PostgreSQL integration suite locally.
    setupFiles: ["dotenv/config"],
    include: ["tests/**/*.test.ts"],
    exclude: ["dist/**", "node_modules/**"],
    globals: false,
    clearMocks: true,
    restoreMocks: true,
  },
});
