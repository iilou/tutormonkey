import { execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const isWindows = process.platform === "win32";
const WORKER_MODULE = "app.features.indexing.worker";
const LOCAL_PARSERS = { PDF_PARSER: "pdfium-rapidocr", SLIDES_PARSER: "python-pptx-rapidocr" };

const services = [
  {
    name: "auth",
    command: "pnpm --dir apps/web local-auth",
    isRunning: () => responds("http://127.0.0.1:4000/neondb/auth/ok"),
  },
  {
    name: "api",
    command: "uv run --directory apps/api uvicorn app.main:app --reload --reload-dir app",
    isRunning: () => responds("http://127.0.0.1:8000/health"),
  },
  {
    name: "worker",
    command: `uv run --directory apps/api --group parsers python -m ${WORKER_MODULE}`,
    env: { ...LOCAL_PARSERS, ...process.env },
    isRunning: isWorkerRunning,
  },
  {
    name: "web",
    command: "pnpm --dir apps/web dev",
    isRunning: () => responds("http://127.0.0.1:3000/"),
  },
];

async function responds(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return response.ok;
  } catch {
    return false;
  }
}

function isWorkerRunning() {
  if (isWindows) {
    const query = `@(Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(python|uv)' -and $_.CommandLine -match '${WORKER_MODULE}' }).Count`;
    const count = execFileSync("powershell.exe", ["-NoProfile", "-Command", query], { encoding: "utf8" });
    return Number(count) > 0;
  }
  return succeeds("pgrep", ["-f", `python.* -m ${WORKER_MODULE}`]);
}

function succeeds(file, args) {
  try {
    execFileSync(file, args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function startContainers() {
  if (!succeeds("docker", ["info"])) {
    console.log("Starting Docker Desktop…");
    execFileSync("docker", ["desktop", "start"], { stdio: "inherit" });
  }
  startCompose("infra/local/compose.yml");
}

function startCompose(file) {
  execFileSync("docker", ["compose", "-f", file, "up", "-d", "--wait"], { cwd: root, stdio: "inherit" });
}

function startLangfuse() {
  try {
    startCompose("infra/local/langfuse.yml");
  } catch {
    console.error("Langfuse did not start, so nothing is traced. The app works without it, but evals won't run.");
  }
}

function start({ name, command, env }) {
  const child = spawn(command, { cwd: root, env, shell: true, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on("line", (line) => console.log(`[${name}] ${line}`));
  }
  child.on("exit", (code) => console.log(`[${name}] stopped with code ${code}`));
  return child;
}

async function waitUntilRunning(service, child) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) {
      return false;
    }
    if (await service.isRunning()) {
      return true;
    }
    await sleep(1000);
  }
  return false;
}

try {
  startContainers();
} catch {
  console.error("The containers did not start. Open Docker Desktop, wait until it is running, then try again.");
  process.exit(1);
}
startLangfuse();

const started = [];
for (const service of services) {
  if (await service.isRunning()) {
    console.log(`${service.name} is already running.`);
  } else {
    console.log(`Starting ${service.name}…`);
    started.push({ service, child: start(service) });
  }
}

process.on("SIGINT", () => console.log("Stopping…"));

const failed = [];
for (const { service, child } of started) {
  if (!(await waitUntilRunning(service, child))) {
    failed.push(service.name);
  }
}

if (failed.length > 0) {
  console.error(`Did not start: ${failed.join(", ")}. See the log above.`);
  process.exitCode = 1;
} else {
  console.log("Ready: http://localhost:3000");
}
if (started.some(({ child }) => child.exitCode === null)) {
  console.log("Press Ctrl+C to stop what this command started.");
}
