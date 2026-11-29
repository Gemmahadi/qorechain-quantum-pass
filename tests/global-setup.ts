import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = 18080;
const PID_FILE = path.join(__dirname, ".fwd-proxy.pid");

function waitForPort(port: number, timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const sock = net.connect(port, "127.0.0.1");
      sock.on("connect", () => {
        sock.destroy();
        resolve();
      });
      sock.on("error", () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`forward proxy did not listen on ${port} in time`));
        } else {
          setTimeout(tryOnce, 200);
        }
      });
    };
    tryOnce();
  });
}

export default async function globalSetup() {
  const child: ChildProcess = spawn(
    process.execPath,
    [path.join(__dirname, "forward-proxy.mjs")],
    { detached: true, stdio: "ignore", env: process.env },
  );
  child.unref();
  if (!child.pid) throw new Error("could not spawn forward proxy");
  writeFileSync(PID_FILE, String(child.pid));
  await waitForPort(PORT);
}
