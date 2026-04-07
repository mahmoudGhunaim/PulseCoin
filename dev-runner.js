import { spawn } from "node:child_process";

const children = [];
const isWindows = process.platform === "win32";

function startProcess(command, args, label) {
  const child = spawn(command, args, {
    stdio: "inherit",
    shell: false,
  });

  child.on("error", (error) => {
    console.error(`${label} failed to start: ${error.message}`);
    shutdown();
  });

  child.on("exit", (code) => {
    if (code !== null && code !== 0) {
      console.error(`${label} exited with code ${code}`);
      shutdown();
    }
  });

  children.push(child);
}

function shutdown() {
  while (children.length) {
    const child = children.pop();
    if (!child.killed) {
      child.kill();
    }
  }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

if (isWindows) {
  startProcess(process.execPath, ["api-server.js"], "API server");
  startProcess("cmd.exe", ["/d", "/s", "/c", "npm run dev -- --host"], "Vite dev server");
} else {
  startProcess(process.execPath, ["api-server.js"], "API server");
  startProcess("npm", ["run", "dev", "--", "--host"], "Vite dev server");
}
