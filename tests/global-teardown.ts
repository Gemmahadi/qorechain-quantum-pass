import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PID_FILE = path.join(__dirname, ".fwd-proxy.pid");

export default async function globalTeardown() {
  try {
    const pid = Number(readFileSync(PID_FILE, "utf8").trim());
    if (pid) process.kill(pid, "SIGTERM");
  } catch {
    // proxy already gone — nothing to stop
  }
  try {
    rmSync(PID_FILE, { force: true });
  } catch {
    // ignore
  }
}
