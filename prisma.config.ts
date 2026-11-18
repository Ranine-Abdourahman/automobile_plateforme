import { defineConfig } from "prisma/config";

// Prisma CLI does not load .env files by itself. Variables already present in
// the environment (CI, hosting, tests) take precedence.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on the process environment.
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection when the host provides a pooler.
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
});
