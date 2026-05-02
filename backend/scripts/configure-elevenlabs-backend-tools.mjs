import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, "..");
const demoDir = path.resolve(backendDir, "..");
const voiceAgentsRoot = path.resolve(backendDir, "../../..");
const agentDir = path.join(demoDir, "elevenlabs-agent");
const agentConfigPath = path.join(
  agentDir,
  "agent_configs/Turnkey-Rental-Outreach-Qualifier.json",
);

const toolAuthHeader = "X-Backend-Shared-Secret";
const backendSecretPlaceholder = "secret__backend_tool_shared_secret";
const backendSecretTemplate = `{{${backendSecretPlaceholder}}}`;
const legacySecretPlaceholder = "secret__n8n_shared_secret";
const postCallWebhookName = "Turnkey Rental Demo Backend Post-Call";
const postCallWebhookPath = "/api/webhooks/elevenlabs/post-call";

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

loadEnvFile(path.join(voiceAgentsRoot, ".env.local"));
loadEnvFile(path.join(voiceAgentsRoot, ".env"));
loadEnvFile(path.join(demoDir, ".env.local"));
loadEnvFile(path.join(demoDir, ".env"));
loadEnvFile(path.join(backendDir, ".env.local"), true);
loadEnvFile(path.join(backendDir, ".env"), true);

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const push = args.has("--push");
const setupPostCallWebhook = args.has("--setup-post-call-webhook");
const printSecret = args.has("--print-secret");

if (dryRun && push) {
  throw new Error("--push cannot be combined with --dry-run.");
}

if (dryRun && setupPostCallWebhook) {
  throw new Error("--setup-post-call-webhook cannot be combined with --dry-run.");
}

const backendBaseUrl = getBackendBaseUrl();
const toolSharedSecret = getToolSharedSecret();
const postCallWebhookUrl = joinUrl(backendBaseUrl, postCallWebhookPath);

const updatedFiles = [];
const plannedToolUrls = {};

for (const [toolName, tool] of Object.entries(toolConfigs)) {
  const url = joinUrl(backendBaseUrl, tool.path);
  plannedToolUrls[toolName] = url;
  const changed = await patchToolConfig(tool.file, url, toolSharedSecret, dryRun);

  if (changed) {
    updatedFiles.push(tool.file);
  }
}

const agentConfigChanged = await patchAgentConfig(toolSharedSecret, dryRun);
if (agentConfigChanged) {
  updatedFiles.push(agentConfigPath);
}

let postCallWebhookSetupResult = null;
if (setupPostCallWebhook) {
  postCallWebhookSetupResult = await setupElevenLabsPostCallWebhook({
    webhookUrl: postCallWebhookUrl,
    printSecret,
  });
}

if (push) {
  runElevenLabsCli(["tools", "push"]);
  runElevenLabsCli(["agents", "push"]);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      dryRun,
      backendBaseUrl,
      plannedToolUrls,
      toolAuthHeaders: toolSharedSecret ? [toolAuthHeader] : [],
      postCallWebhookUrl,
      postCallWebhookSetupResult,
      updatedFiles,
      pushed: push,
      notes: [
        "This backend patcher is separate from scripts/configure-elevenlabs-tools.mjs and does not modify it.",
        "Post-call webhook API setup only runs with --setup-post-call-webhook.",
      ],
    },
    null,
    2,
  ),
);

async function patchToolConfig(filePath, url, secret, isDryRun) {
  const original = await readJson(filePath);
  const config = structuredClone(original);

  config.api_schema = config.api_schema || {};
  config.api_schema.url = url;
  config.api_schema.method = config.api_schema.method || "POST";
  config.api_schema.request_headers = config.api_schema.request_headers || {};
  config.api_schema.request_headers["Content-Type"] = "application/json";
  delete config.api_schema.request_headers["X-N8N-Shared-Secret"];

  if (secret) {
    config.dynamic_variables = config.dynamic_variables || {};
    config.dynamic_variables.dynamic_variable_placeholders =
      config.dynamic_variables.dynamic_variable_placeholders || {};
    delete config.dynamic_variables.dynamic_variable_placeholders[legacySecretPlaceholder];
    config.dynamic_variables.dynamic_variable_placeholders[backendSecretPlaceholder] =
      secret;
    config.api_schema.request_headers[toolAuthHeader] = backendSecretTemplate;
  }

  return writeJsonIfChanged(filePath, original, config, isDryRun);
}

async function patchAgentConfig(secret, isDryRun) {
  const original = await readJson(agentConfigPath);
  const config = structuredClone(original);

  if (secret) {
    const placeholders =
      config.conversation_config?.agent?.dynamic_variables
        ?.dynamic_variable_placeholders;

    if (!placeholders) {
      throw new Error(
        `Agent config is missing dynamic variable placeholders: ${agentConfigPath}`,
      );
    }

    delete placeholders[legacySecretPlaceholder];
    placeholders[backendSecretPlaceholder] = secret;
  }

  return writeJsonIfChanged(agentConfigPath, original, config, isDryRun);
}

async function setupElevenLabsPostCallWebhook({ webhookUrl, printSecret: allowSecretPrint }) {
  const apiKey = requireEnv("ELEVENLABS_API_KEY");
  const agentId = requireEnv("ELEVENLABS_AGENT_ID");
  const headers = {
    "Content-Type": "application/json",
    "xi-api-key": apiKey,
  };

  const existingWebhooks = await listWorkspaceWebhooks(headers);
  const configuredWebhook = existingWebhooks.find(
    (candidate) =>
      getWebhookId(candidate) &&
      getWebhookId(candidate) === process.env.ELEVENLABS_POST_CALL_WEBHOOK_ID,
  );
  const exactUrlWebhook = existingWebhooks.find(
    (candidate) => getWebhookUrl(candidate) === webhookUrl,
  );
  const existing = exactUrlWebhook || configuredWebhook;

  if (configuredWebhook && getWebhookUrl(configuredWebhook) !== webhookUrl && !exactUrlWebhook) {
    throw new Error(
      [
        "ELEVENLABS_POST_CALL_WEBHOOK_ID points at a different webhook_url.",
        "ElevenLabs PATCH /workspace/webhooks/:id does not update webhook_url.",
        "Create a new backend webhook with --setup-post-call-webhook --print-secret, then save the returned id and secret.",
      ].join(" "),
    );
  }

  if (!existing && !allowSecretPrint) {
    throw new Error(
      "Creating a new HMAC webhook returns a one-time secret. Re-run with --print-secret in a private terminal so you can save ELEVENLABS_POST_CALL_WEBHOOK_SECRET.",
    );
  }

  let webhookId;
  let webhookSecret = "";
  let created = false;

  if (existing) {
    webhookId = getWebhookId(existing);
  } else {
    const createdWebhook = await elevenlabsJson("/workspace/webhooks", {
      method: "POST",
      headers,
      body: {
        settings: {
          auth_type: "hmac",
          name: postCallWebhookName,
          webhook_url: webhookUrl,
        },
      },
    });
    webhookId = createdWebhook.webhook_id;
    webhookSecret = createdWebhook.webhook_secret || "";
    created = true;
  }

  if (!webhookId) {
    throw new Error("ElevenLabs did not return a workspace webhook id.");
  }

  await elevenlabsJson(`/workspace/webhooks/${webhookId}`, {
    method: "PATCH",
    headers,
    body: {
      is_disabled: false,
      name: postCallWebhookName,
      retry_enabled: true,
    },
  });

  const agent = await elevenlabsJson(`/convai/agents/${agentId}`, {
    headers,
  });
  const platformSettings = copyRecord(agent.platform_settings);
  const workspaceOverrides = copyRecord(platformSettings.workspace_overrides);
  const webhooks = copyRecord(workspaceOverrides.webhooks);

  workspaceOverrides.webhooks = {
    ...webhooks,
    post_call_webhook_id: webhookId,
    events: ["transcript"],
    send_audio: false,
  };
  platformSettings.workspace_overrides = workspaceOverrides;

  await elevenlabsJson(`/convai/agents/${agentId}`, {
    method: "PATCH",
    headers,
    body: {
      platform_settings: platformSettings,
    },
  });

  return {
    created,
    webhookId,
    webhookUrl,
    agentId,
    retryEnabled: true,
    envToSave: {
      ELEVENLABS_POST_CALL_WEBHOOK_ID: webhookId,
      ...(webhookSecret
        ? {
            ELEVENLABS_POST_CALL_WEBHOOK_SECRET: allowSecretPrint
              ? webhookSecret
              : "<created but hidden>",
          }
        : {}),
    },
    note: webhookSecret
      ? "Save the webhook secret immediately; ElevenLabs does not reveal it again."
      : "Existing webhook reused; keep the previously saved HMAC secret.",
  };
}

async function listWorkspaceWebhooks(headers) {
  const response = await elevenlabsJson("/workspace/webhooks", {
    headers,
    query: {
      include_usages: true,
    },
  });

  if (Array.isArray(response)) return response;
  return response.webhooks || response.data || [];
}

async function elevenlabsJson(pathname, options) {
  const apiBaseUrl = normalizeBaseUrl(
    process.env.ELEVENLABS_API_BASE_URL || "https://api.elevenlabs.io/v1",
    "ELEVENLABS_API_BASE_URL",
  );
  const url = new URL(pathname.replace(/^\/+/, ""), `${apiBaseUrl}/`);

  for (const [key, value] of Object.entries(options.query || {})) {
    if (value !== undefined) {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url, {
    method: options.method || "GET",
    headers: options.headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let body;

  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }

  if (!response.ok) {
    throw new Error(
      `${options.method || "GET"} ${url.toString()} failed: ${response.status} ${JSON.stringify(body)}`,
    );
  }

  return body;
}

async function readJson(filePath) {
  return JSON.parse(await fsPromises.readFile(filePath, "utf8"));
}

async function writeJsonIfChanged(filePath, original, next, isDryRun) {
  const originalJson = `${JSON.stringify(original, null, 4)}\n`;
  const nextJson = `${JSON.stringify(next, null, 4)}\n`;

  if (originalJson === nextJson) {
    return false;
  }

  if (!isDryRun) {
    await fsPromises.writeFile(filePath, nextJson);
  }

  return true;
}

function runElevenLabsCli(args) {
  const result = spawnSync("elevenlabs", args, {
    cwd: agentDir,
    stdio: "inherit",
    env: process.env,
  });

  if (result.status !== 0) {
    throw new Error(`elevenlabs ${args.join(" ")} failed with exit code ${result.status}`);
  }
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

function getToolSharedSecret() {
  return (
    process.env.ELEVENLABS_TOOL_SHARED_SECRET ||
    process.env.BACKEND_TOOL_SHARED_SECRET ||
    process.env.BACKEND_SHARED_SECRET ||
    process.env.N8N_WEBHOOK_SHARED_SECRET ||
    ""
  ).trim();
}

function joinUrl(baseUrl, pathname) {
  return new URL(pathname.replace(/^\/+/, ""), `${normalizeBaseUrl(baseUrl)}/`).toString();
}

function normalizeBaseUrl(value, label) {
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

function getWebhookId(webhook) {
  return webhook?.webhook_id || webhook?.id;
}

function getWebhookUrl(webhook) {
  return webhook?.webhook_url || webhook?.url || webhook?.settings?.webhook_url;
}

function getWebhookName(webhook) {
  return webhook?.name || webhook?.settings?.name;
}

function copyRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...value }
    : {};
}

function requireEnv(name) {
  if (!process.env[name]) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return process.env[name];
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
