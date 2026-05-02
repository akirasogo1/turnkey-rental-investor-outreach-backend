import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, "..");
const runtimeDir = path.join(backendDir, "runtime");
const statePath = path.join(runtimeDir, "cloudflare-tunnel.json");
const localBaseUrl = (
  process.env.TURNKEY_BACKEND_BASE_URL ||
  process.env.BACKEND_LOCAL_BASE_URL ||
  "http://localhost:4330"
).replace(/\/+$/, "");
const protocol = process.env.TURNKEY_CLOUDFLARE_TUNNEL_PROTOCOL || "http2";
const urlPattern = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i;

const { command, args } = buildTunnelProcess();

console.error(`Starting Cloudflare tunnel for ${localBaseUrl}...`);
console.error(`Command: ${command} ${args.join(" ")}`);

const child = spawn(command, args, {
  cwd: backendDir,
  env: process.env,
  stdio: ["inherit", "pipe", "pipe"]
});

let publicUrl = null;

child.stdout.on("data", (chunk) => handleOutput(chunk, process.stdout));
child.stderr.on("data", (chunk) => handleOutput(chunk, process.stderr));

child.on("exit", (code, signal) => {
  if (signal) {
    console.error(`Cloudflare tunnel stopped by ${signal}.`);
  } else {
    console.error(`Cloudflare tunnel exited with code ${code ?? "unknown"}.`);
  }
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

function handleOutput(chunk, stream) {
  const text = String(chunk);
  stream.write(text);

  if (!publicUrl) {
    const match = text.match(urlPattern);
    if (match?.[0]) {
      publicUrl = match[0].replace(/\/+$/, "");
      writeState(publicUrl);
    }
  }
}

function writeState(publicBaseUrl) {
  const urls = {
    BACKEND_PUBLIC_BASE_URL: publicBaseUrl,
    BACKEND_CHECK_BOOKING_SLOTS_URL: `${publicBaseUrl}/api/tools/check-booking-slots`,
    BACKEND_RESERVE_STRATEGY_CALL_URL: `${publicBaseUrl}/api/tools/reserve-strategy-call`,
    BACKEND_CREATE_HUMAN_FOLLOWUP_URL: `${publicBaseUrl}/api/tools/create-human-followup`,
    BACKEND_SUPPRESS_CONTACT_URL: `${publicBaseUrl}/api/tools/suppress-contact`,
    BACKEND_CAPTURE_DISPOSITION_URL: `${publicBaseUrl}/api/tools/capture-outreach-disposition`,
    BACKEND_ELEVENLABS_POST_CALL_WEBHOOK_URL: `${publicBaseUrl}/api/webhooks/elevenlabs/post-call`
  };

  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.writeFileSync(
    statePath,
    `${JSON.stringify(
      {
        provider: "cloudflare-quick-tunnel",
        publicBaseUrl,
        localBaseUrl,
        startedAt: new Date().toISOString(),
        urls
      },
      null,
      2
    )}\n`
  );

  console.log(`\nBACKEND_PUBLIC_BASE_URL=${publicBaseUrl}`);
  for (const [name, value] of Object.entries(urls)) {
    console.log(`${name}=${value}`);
  }
  console.log(`State written to ${statePath}`);
}

function buildTunnelProcess() {
  const resolved = resolveCloudflaredCommand();
  if (resolved.viaWrangler) {
    return resolved;
  }

  return {
    command: resolved.command,
    args: ["tunnel", "--url", localBaseUrl, "--protocol", protocol]
  };
}

function resolveCloudflaredCommand() {
  if (process.env.CLOUDFLARED_BIN) {
    return { command: process.env.CLOUDFLARED_BIN, args: [] };
  }

  const globalCloudflared = commandExists("cloudflared");
  if (globalCloudflared) {
    return { command: globalCloudflared, args: [] };
  }

  const wranglerManagedRoot = path.join(
    process.env.HOME || "",
    ".config",
    ".wrangler",
    "cloudflared"
  );
  if (fs.existsSync(wranglerManagedRoot)) {
    const candidate = fs
      .readdirSync(wranglerManagedRoot)
      .sort()
      .reverse()
      .map((version) => path.join(wranglerManagedRoot, version, "cloudflared"))
      .find((entry) => fs.existsSync(entry));
    if (candidate) {
      return { command: candidate, args: [] };
    }
  }

  const wrangler = commandExists("wrangler");
  if (wrangler) {
    return {
      command: wrangler,
      args: ["tunnel", "quick-start", localBaseUrl],
      viaWrangler: true
    };
  }

  const npx = commandExists("npx");
  if (npx) {
    return {
      command: npx,
      args: ["--yes", "wrangler", "tunnel", "quick-start", localBaseUrl],
      viaWrangler: true
    };
  }

  throw new Error("Cloudflare tunnel support was not found. Install wrangler or cloudflared.");
}

function commandExists(command) {
  const result = spawnSync("sh", ["-lc", `command -v ${command}`], {
    encoding: "utf8"
  });
  return result.status === 0 ? result.stdout.trim() : "";
}
