import "dotenv/config";
import { spawn } from "node:child_process";

const port = Number(process.env.PORT || 5000);
let running = false;

try {
  const response = await fetch(`http://127.0.0.1:${port}/health`, {
    signal: AbortSignal.timeout(1200),
  });
  if (response.ok) {
    const health = await response.json();
    running = health?.success === true && health?.data?.status === "ok";
  }
} catch {}

if (running) {
  console.log(`JamRoom API is already running on port ${port}. Reusing it.`);
} else {
  const server = spawn(
    process.execPath,
    ["--use-system-ca", "--watch", "src/server.js"],
    {
      stdio: "inherit",
      env: process.env,
    },
  );

  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    server.kill(signal);
    process.exitCode = signal === "SIGINT" ? 130 : 0;
  };

  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));
  server.on("exit", (code, signal) => {
    if (!stopping) process.exitCode = code ?? (signal ? 1 : 0);
  });
}
