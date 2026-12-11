import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Load backend/.env so TEST_DATABASE_URL enables the PostgreSQL integration suite locally.
    setupFiles: ["dotenv/config"],
    include: ["tests/**/*.test.ts"],
    exclude: ["dist/**", "node_modules/**"],
    // Integration suites share one test database and TRUNCATE it, so files must not run concurrently.
    // `npm run test:integration` also reuses one worker process for every file (--maxWorkers=1 --no-isolate):
    // on Windows with Node 24 a fresh worker sometimes dies while starting (exit 0xC0000409), skipping a file.
    fileParallelism: false,
    globals: false,
    clearMocks: true,
    restoreMocks: true,
  },
});
