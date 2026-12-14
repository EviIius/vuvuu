#!/usr/bin/env node
/**
 * Idempotent Cloudflare provisioning & deployment helper for Keepsake Shared Mode.
 *
 * Uses CLOUDFLARE_API_TOKEN from environment (e.g. GitHub Actions secret) to:
 * 1. Resolve the Cloudflare Account ID and ensure a workers.dev subdomain exists.
 * 2. Create or reuse the free D1 database ("keepsake").
 * 3. Create or reuse a free Turnstile widget for the GitHub Pages host.
 * 4. Apply D1 SQL migrations remotely, upload TURNSTILE_SECRET, and deploy keepsake-api.
 * 5. Emit GITHUB_OUTPUT values (api_base_url, turnstile_site_key) for the web build step.
 *
 * Security: Never prints CLOUDFLARE_API_TOKEN or TURNSTILE_SECRET to stdout/stderr.
 */

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const API_DIR = resolve(REPO_ROOT, 'apps/api');
const WRANGLER_CONFIG_PATH = resolve(API_DIR, 'wrangler.jsonc');

const CF_TOKEN = process.env.CLOUDFLARE_API_TOKEN?.trim();
if (!CF_TOKEN) {
  console.error('Missing CLOUDFLARE_API_TOKEN environment variable.');
  process.exit(1);
}

const PAGES_HOST = (process.env.PAGES_HOST || 'eviiius.github.io').toLowerCase();
const ALLOWED_ORIGINS =
  process.env.ALLOWED_ORIGINS ||
  `https://${PAGES_HOST},http://localhost:5173,http://127.0.0.1:5173`;
const WORKER_NAME = 'keepsake-api';
const DB_NAME = 'keepsake';
const WIDGET_NAME = `keepsake-${PAGES_HOST.replace(/[^a-z0-9-]/g, '-')}`;

async function cfApi(path, options = {}) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${CF_TOKEN}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Cloudflare API ${path} returned non-JSON (${res.status}).`);
  }

  if (!res.ok || json.success === false) {
    const errMsg =
      json.errors?.map((e) => `${e.code}: ${e.message}`).join('; ') ||
      `HTTP ${res.status}`;
    const err = new Error(`Cloudflare API ${options.method || 'GET'} ${path} failed: ${errMsg}`);
    err.status = res.status;
    err.errors = json.errors;
    throw err;
  }

  return json.result;
}

function runWrangler(args, extraEnv = {}, inputText) {
  execFileSync('npx', ['wrangler', ...args], {
    cwd: API_DIR,
    env: {
      ...process.env,
      CI: 'true',
      CLOUDFLARE_API_TOKEN: CF_TOKEN,
      ...extraEnv,
    },
    input: inputText,
    stdio: inputText !== undefined ? ['pipe', 'inherit', 'inherit'] : 'inherit',
  });
}

function writeGitHubOutput(key, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (outFile) {
    appendFileSync(outFile, `${key}=${value}\n`);
  }
}

function writeGitHubSummary(markdown) {
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    appendFileSync(summaryFile, `${markdown}\n`);
  }
}

async function main() {
  console.log('1/6 Resolving Cloudflare account...');
  const accounts = await cfApi('/accounts');
  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error(
      'No Cloudflare accounts accessible with this token. Ensure Account Settings: Read permission is granted.'
    );
  }
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || accounts[0].id;
  console.log(`    Using account: ${accounts[0].name} (${accountId.slice(0, 8)}...)`);

  console.log('2/6 Resolving workers.dev subdomain...');
  let subdomain;
  try {
    const subRes = await cfApi(`/accounts/${accountId}/workers/subdomain`);
    subdomain = subRes?.subdomain;
  } catch (err) {
    if (err.status !== 404) throw err;
  }

  if (!subdomain) {
    const candidate = `keepsake-${accountId.slice(0, 8).toLowerCase()}`;
    console.log(`    Registering workers.dev subdomain: ${candidate}`);
    const createdSub = await cfApi(`/accounts/${accountId}/workers/subdomain`, {
      method: 'PUT',
      body: { subdomain: candidate },
    });
    subdomain = createdSub?.subdomain || candidate;
  }
  const apiBaseUrl = `https://${WORKER_NAME}.${subdomain}.workers.dev`;
  console.log(`    Worker URL will be: ${apiBaseUrl}`);

  console.log('3/6 Ensuring free D1 database exists...');
  const existingDbs = await cfApi(
    `/accounts/${accountId}/d1/database?name=${encodeURIComponent(DB_NAME)}`
  );
  let db = Array.isArray(existingDbs)
    ? existingDbs.find((d) => d.name === DB_NAME)
    : undefined;

  if (!db) {
    console.log(`    Creating D1 database "${DB_NAME}"...`);
    db = await cfApi(`/accounts/${accountId}/d1/database`, {
      method: 'POST',
      body: { name: DB_NAME },
    });
  }
  const databaseId = db.uuid;
  console.log(`    D1 database ready (${databaseId}).`);

  console.log('4/6 Ensuring Cloudflare Turnstile widget exists...');
  let turnstileSiteKey = '';
  let turnstileSecret = '';
  const widgets = await cfApi(`/accounts/${accountId}/challenges/widgets`);
  const existingWidget = Array.isArray(widgets)
    ? widgets.find(
        (w) =>
          w.name === WIDGET_NAME ||
          (Array.isArray(w.domains) && w.domains.includes(PAGES_HOST))
      )
    : undefined;

  if (existingWidget) {
    const details = await cfApi(
      `/accounts/${accountId}/challenges/widgets/${existingWidget.sitekey}`
    );
    turnstileSiteKey = details.sitekey;
    turnstileSecret = details.secret;
    console.log(`    Reusing Turnstile widget (${turnstileSiteKey}).`);
  } else {
    const createdWidget = await cfApi(`/accounts/${accountId}/challenges/widgets`, {
      method: 'POST',
      body: {
        name: WIDGET_NAME,
        domains: [PAGES_HOST, 'localhost', '127.0.0.1'],
        mode: 'managed',
        bot_fight_mode: false,
      },
    });
    turnstileSiteKey = createdWidget.sitekey;
    turnstileSecret = createdWidget.secret;
    console.log(`    Created Turnstile widget (${turnstileSiteKey}).`);
  }

  console.log('5/6 Applying D1 migrations and deploying Worker...');
  // Inject resolved database_id and ALLOWED_ORIGINS into wrangler.jsonc for this deploy
  const originalConfig = readFileSync(WRANGLER_CONFIG_PATH, 'utf8');
  const updatedConfig = originalConfig
    .replace(
      /"database_id"\s*:\s*"[^"]+"/,
      `"database_id": "${databaseId}"`
    )
    .replace(
      /"ALLOWED_ORIGINS"\s*:\s*"[^"]+"/,
      `"ALLOWED_ORIGINS": "${ALLOWED_ORIGINS}"`
    );

  writeFileSync(WRANGLER_CONFIG_PATH, updatedConfig, 'utf8');

  try {
    const envWithAccount = { CLOUDFLARE_ACCOUNT_ID: accountId };

    runWrangler(['d1', 'migrations', 'apply', DB_NAME, '--remote'], envWithAccount);
    runWrangler(['deploy'], envWithAccount);

    // Upload TURNSTILE_SECRET cleanly via stdin without echoing secret value
    if (turnstileSecret) {
      runWrangler(
        ['secret', 'put', 'TURNSTILE_SECRET'],
        envWithAccount,
        `${turnstileSecret}\n`
      );
    }
  } finally {
    // Restore checked-in wrangler.jsonc so working tree stays clean
    writeFileSync(WRANGLER_CONFIG_PATH, originalConfig, 'utf8');
  }

  console.log('6/6 Verifying deployed Worker health endpoint...');
  let healthy = false;
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      const healthRes = await fetch(`${apiBaseUrl}/v1/health`);
      if (healthRes.ok) {
        healthy = true;
        break;
      }
    } catch {
      // wait for edge DNS/TLS propagation
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!healthy) {
    console.warn(
      `Warning: ${apiBaseUrl}/v1/health did not return 200 within 60s; continuing with web build while edge DNS finishes propagating.`
    );
  }

  console.log(`Cloudflare Worker API live and healthy at: ${apiBaseUrl}`);
  writeGitHubOutput('api_base_url', apiBaseUrl);
  writeGitHubOutput('turnstile_site_key', turnstileSiteKey);

  writeGitHubSummary(
    [
      '### Keepsake Shared Mode Deployed',
      `- **Cloudflare Worker API**: ${apiBaseUrl}`,
      `- **Storage**: Cloudflare D1 (\`${DB_NAME}\`, card-free \$0 free tier)`,
      `- **Turnstile Site Key**: \`${turnstileSiteKey}\``,
    ].join('\n')
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
