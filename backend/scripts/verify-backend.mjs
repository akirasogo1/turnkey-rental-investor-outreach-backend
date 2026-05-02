import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, "..");
const demoDir = path.resolve(backendDir, "..");
const voiceAgentsRoot = path.resolve(backendDir, "../../..");
const agentDir = path.join(demoDir, "elevenlabs-agent");

const toolConfigs = {
  "check-booking-slots": {
    file: path.join(agentDir, "tool_configs/check-booking-slots.json"),
    path: "/api/tools/check-booking-slots",
  },
  "reserve-strategy-call": {
    file: path.join(agentDir, "tool_configs/reserve-strategy-call.json"),
    path: "/api/tools/reserve-strategy-call",
  },
  "create-human-followup": {
    file: path.join(agentDir, "tool_configs/create-human-followup.json"),
    path: "/api/tools/create-human-followup",
  },
  "suppress-contact": {
    file: path.join(agentDir, "tool_configs/suppress-contact.json"),
    path: "/api/tools/suppress-contact",
  },
  "capture-outreach-disposition": {
    file: path.join(agentDir, "tool_configs/capture-outreach-disposition.json"),
    path: "/api/tools/capture-outreach-disposition",
  },
};

const requiredBackendFiles = [
  "src/integrations/elevenlabs.ts",
  "src/services/elevenlabs-config.ts",
  "scripts/configure-elevenlabs-backend-tools.mjs",
  "scripts/smoke-test-tools.mjs"
];

loadEnvFile(path.join(voiceAgentsRoot, ".env.local"));
loadEnvFile(path.join(voiceAgentsRoot, ".env"));
loadEnvFile(path.join(demoDir, ".env.local"));
loadEnvFile(path.join(demoDir, ".env"));
loadEnvFile(path.join(backendDir, ".env.local"), true);
loadEnvFile(path.join(backendDir, ".env"), true);

const args = new Set(process.argv.slice(2));
const strict = args.has("--strict");
const checkHttp = args.has("--http") || args.has("--health");
const backendBaseUrl = getBackendBaseUrl();
const postCallWebhookUrl = joinUrl(backendBaseUrl, "/api/webhooks/elevenlabs/post-call");
const problems = [];
const warnings = [];

const fileChecks = requiredBackendFiles.map((relativePath) => {
  const absolutePath = path.join(backendDir, relativePath);
  const exists = fs.existsSync(absolutePath);

  if (!exists) {
    problems.push(`Missing backend file: ${relativePath}`);
  }

  return {
    path: relativePath,
    exists,
  };
});

const toolChecks = [];
for (const [toolName, tool] of Object.entries(toolConfigs)) {
  const expectedUrl = joinUrl(backendBaseUrl, tool.path);
  const exists = fs.existsSync(tool.file);
  let actualUrl = null;
  let hasBackendAuthHeader = false;
  let hasLegacyAuthHeader = false;
  let hasLegacySecretPlaceholder = false;

  if (exists) {
    const config = await readJson(tool.file);
    actualUrl = config.api_schema?.url || null;
    hasBackendAuthHeader =
      config.api_schema?.request_headers?.["X-Backend-Shared-Secret"] !== undefined;
    hasLegacyAuthHeader =
      config.api_schema?.request_headers?.["X-N8N-Shared-Secret"] !== undefined;
    hasLegacySecretPlaceholder =
      config.dynamic_variables?.dynamic_variable_placeholders?.secret__n8n_shared_secret !==
      undefined;

    if (actualUrl !== expectedUrl) {
      warnings.push(
        `${toolName} points at ${actualUrl || "<missing>"} instead of ${expectedUrl}`,
      );
    }

    if (!hasBackendAuthHeader) {
      warnings.push(`${toolName} is missing X-Backend-Shared-Secret.`);
    }

    if (hasLegacyAuthHeader || hasLegacySecretPlaceholder) {
      warnings.push(`${toolName} still contains legacy n8n auth config.`);
    }
  } else {
    problems.push(`Missing ElevenLabs tool config: ${tool.file}`);
  }

  toolChecks.push({
    toolName,
    exists,
    expectedUrl,
    actualUrl,
    urlMatchesBackend: actualUrl === expectedUrl,
    hasBackendAuthHeader,
    hasLegacyAuthHeader,
    hasLegacySecretPlaceholder,
  });
}

const envChecks = {
  BACKEND_BASE_URL: present(process.env.BACKEND_BASE_URL),
  BACKEND_PUBLIC_BASE_URL: present(process.env.BACKEND_PUBLIC_BASE_URL),
  PUBLIC_BASE_URL: present(process.env.PUBLIC_BASE_URL),
  ELEVENLABS_API_KEY: present(process.env.ELEVENLABS_API_KEY),
  ELEVENLABS_AGENT_ID: present(process.env.ELEVENLABS_AGENT_ID),
  ELEVENLABS_AGENT_PHONE_NUMBER_ID: present(
    process.env.ELEVENLABS_AGENT_PHONE_NUMBER_ID,
  ),
  ELEVENLABS_TOOL_SHARED_SECRET:
    present(process.env.ELEVENLABS_TOOL_SHARED_SECRET) ||
    present(process.env.BACKEND_TOOL_SHARED_SECRET) ||
    present(process.env.BACKEND_SHARED_SECRET) ||
    present(process.env.N8N_WEBHOOK_SHARED_SECRET),
  ELEVENLABS_POST_CALL_WEBHOOK_ID: present(
    process.env.ELEVENLABS_POST_CALL_WEBHOOK_ID,
  ),
  ELEVENLABS_POST_CALL_WEBHOOK_SECRET:
    present(process.env.ELEVENLABS_POST_CALL_WEBHOOK_SECRET) ||
    present(process.env.ELEVENLABS_WEBHOOK_SECRET),
  TWILIO_ACCOUNT_SID: present(process.env.TWILIO_ACCOUNT_SID),
  TWILIO_AUTH_TOKEN: present(process.env.TWILIO_AUTH_TOKEN),
  TWILIO_FROM_NUMBER: present(process.env.TWILIO_FROM_NUMBER),
};

if (!envChecks.ELEVENLABS_API_KEY) {
  warnings.push("ELEVENLABS_API_KEY is missing; outbound call and webhook setup clients are not live-ready.");
}

if (!envChecks.ELEVENLABS_AGENT_PHONE_NUMBER_ID) {
  warnings.push("ELEVENLABS_AGENT_PHONE_NUMBER_ID is missing; outbound Twilio calls cannot be started yet.");
}

let healthCheck = null;
if (checkHttp) {
  healthCheck = await checkBackendHealth(backendBaseUrl);
  if (!healthCheck.ok) {
    problems.push(`Backend health check failed: ${healthCheck.error || healthCheck.status}`);
  }
}

const strictFailures = strict ? [...problems, ...warnings] : problems;
const ok = strictFailures.length === 0;

console.log(
  JSON.stringify(
    {
      ok,
      strict,
      backendBaseUrl,
      postCallWebhookUrl,
      fileChecks,
      envChecks,
      toolChecks,
      healthCheck,
      warnings,
      problems,
      nextSteps: buildNextSteps({ warnings, problems, checkHttp }),
    },
    null,
    2,
  ),
);

if (!ok) {
  process.exitCode = 1;
}

async function checkBackendHealth(baseUrl) {
  const url = joinUrl(baseUrl, "/health");

  try {
    const response = await fetch(url);
    const body = await response.text();

    return {
      ok: response.ok,
      status: response.status,
      url,
      body: safeJson(body),
    };
  } catch (error) {
    return {
      ok: false,
      url,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function buildNextSteps({ warnings: warningList, problems: problemList, checkHttp: didCheckHttp }) {
  const steps = [];

  if (warningList.some((warning) => warning.includes("points at"))) {
    steps.push(
      "Run `node backend/scripts/configure-elevenlabs-backend-tools.mjs` to patch ElevenLabs tool URLs to the backend.",
    );
  }

  if (!didCheckHttp) {
    steps.push(
      "Run this script with `--http` while the backend is running to include the /health check.",
    );
  }

  if (problemList.length === 0 && warningList.length === 0) {
    steps.push("Backend integration files, env shape, and tool URLs look ready.");
  }

  return steps;
}

async function readJson(filePath) {
  return JSON.parse(await fsPromises.readFile(filePath, "utf8"));
}

function getBackendBaseUrl() {
  return normalizeBaseUrl(
    process.env.BACKEND_BASE_URL ||
      process.env.BACKEND_PUBLIC_BASE_URL ||
      process.env.PUBLIC_BASE_URL ||
      "http://127.0.0.1:4330",
    "BACKEND_BASE_URL",
  );
}

function joinUrl(baseUrl, pathname) {
  return new URL(pathname.replace(/^\/+/, ""), `${normalizeBaseUrl(baseUrl)}/`).toString();
}

function normalizeBaseUrl(value, label = "base URL") {
  try {
    const url = new URL(value);
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    throw new Error(`${label} must be a valid absolute URL. Received: ${value}`);
  }
}

function present(value) {
  return Boolean(value && value.trim());
}

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function loadEnvFile(filePath, override = false) {
  let raw;

  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch {
    return;
  }

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) continue;
    const key = trimmed.slice(0, separatorIndex).trim();
    const value = stripQuotes(trimmed.slice(separatorIndex + 1).trim());

    if (override || !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function stripQuotes(value) {
  if (
    (value.startsWith("\"") && value.endsWith("\"")) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}
