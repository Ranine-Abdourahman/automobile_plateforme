/**
 * Starts the built application (`pnpm build` first) on the acceptance
 * database, in production mode, on port 3100 by default:
 *
 *   pnpm acceptance:serve [port]
 *
 * The database address is passed to the server, never printed.
 */
import { spawn } from "node:child_process";
import { enterAcceptanceEnvironment } from "./environment";

process.env.ACCEPTANCE_ALLOW_PRODUCTION_BUILD = "1";
const { databaseName } = enterAcceptanceEnvironment();
const port = process.argv[2] ?? "3100";
console.log(`Application de recette sur http://localhost:${port}, base ${databaseName}.`);
const child = spawn("pnpm", ["exec", "next", "start", "-p", port], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, NODE_ENV: "production", TRUSTED_PROXY_HOPS: process.env.TRUSTED_PROXY_HOPS ?? "0", APP_URL: `http://localhost:${port}` },
});
child.on("exit", (code) => process.exit(code ?? 0));
