// One command to play Territory on your own machine: `npm run play`.
// Boots a private database + login service in Docker (nothing hosted, no
// account, no keys to copy), then starts the game on http://localhost:3000.
import { execFileSync, spawn } from "node:child_process";

const npx = process.platform === "win32" ? "npx.cmd" : "npx";

function run(args, options = {}) {
  return execFileSync(npx, ["supabase", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options });
}

try {
  execFileSync("docker", ["info"], { stdio: "ignore" });
} catch {
  console.error("\nTerritory's local database runs in Docker.\nInstall and open Docker Desktop (https://www.docker.com/products/docker-desktop), then run `npm run play` again.\n");
  process.exit(1);
}

console.log("Starting the local database (the first run downloads it and takes a few minutes)…");
execFileSync(npx, ["supabase", "start", "-x", "vector", "-x", "logflare", "-x", "studio"], { stdio: "inherit" });

// A database left over from an earlier run keeps its old schema: bring it up
// to date so the game and the engine always match.
console.log("Applying any pending database updates…");
execFileSync(npx, ["supabase", "migration", "up"], { stdio: "inherit" });

const status = Object.fromEntries(
  run(["status", "-o", "env"])
    .split("\n")
    .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((match) => [match[1], match[2]]),
);
if (!status.API_URL || !status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
  console.error("Could not read the local stack's keys from `supabase status`.");
  process.exit(1);
}

console.log("\nOpen http://localhost:3000 — create an account, then a league.\nFor an opponent, open a private/incognito window and create a second account.\nPress Ctrl+C to stop the game; `npm run stack:stop` shuts the database down.\n");

const game = spawn(npx, ["next", "dev"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.ANON_KEY,
    SUPABASE_SECRET_KEY: status.SERVICE_ROLE_KEY,
    CRON_SECRET: "local-play",
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    // Local play gets the playtest tools: fast-forward a day, refill moves.
    NEXT_PUBLIC_PLAYTEST_TOOLS: "1",
  },
});
game.on("exit", (code) => process.exit(code ?? 0));
