import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Load backend/.env so TEST_DATABASE_URL enables the PostgreSQL integration suite locally.
    setupFiles: ["dotenv/config"],
    include: ["tests/**/*.test.ts"],
    exclude: ["dist/**", "node_modules/**"],
    // Integration suites share one test database and TRUNCATE it, so files must not run concurrently.
    fileParallelism: false,
    globals: false,
    clearMocks: true,
    restoreMocks: true,
  },
});
