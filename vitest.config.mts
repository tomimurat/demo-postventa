import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Los tests de integración usan una base aparte, nunca la de la demo.
    env: { DATABASE_URL: "file:./test.db" },
    globalSetup: ["./tests/setup-db.ts"],
    fileParallelism: false,
  },
});
