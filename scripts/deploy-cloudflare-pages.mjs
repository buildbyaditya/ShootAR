#!/usr/bin/env node
/**
 * Automated Cloudflare Pages deployment script for Wolves vs Eagles: Wildlands AR.
 *
 * Domain Priority:
 *   1. Try project `shootar`      -> https://shootar.pages.dev
 *   2. Fallback to `playshootar`  -> https://playshootar.pages.dev
 *
 * Detects availability solely from real Cloudflare API / Wrangler responses.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CLIENT_DIR = resolve(ROOT, 'apps/client');
const DIST_DIR = resolve(CLIENT_DIR, 'dist');

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: opts.cwd ?? ROOT,
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', ...(opts.env ?? {}) },
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function checkAuth() {
  const who = run('npx', ['--yes', 'wrangler', 'whoami']);
  if (!who.ok || /not authenticated|please run `wrangler login`/i.test(who.stdout + who.stderr)) {
    console.error('❌ Cloudflare authentication not found.');
    console.error('Set CLOUDFLARE_API_TOKEN (with Cloudflare Pages:Edit, D1:Edit, Workers KV:Edit) or sign in via Cloudflare.');
    process.exit(2);
  }
  console.log('✅ Cloudflare auth verified.');
}

function ensureAndDeployProject(projectName) {
  console.log(`\n🚀 Attempting Cloudflare Pages project "${projectName}" (${projectName}.pages.dev)...`);

  // Attempt to create the project if it doesn't exist yet
  const create = run('npx', [
    '--yes',
    'wrangler',
    'pages',
    'project',
    'create',
    projectName,
    '--production-branch=main',
  ]);

  const combinedCreate = `${create.stdout}\n${create.stderr}`;
  if (!create.ok) {
    // Project already exists on THIS account -> proceed to deploy;
    // Project name unavailable / taken by another account -> fail over!
    if (/already exists/i.test(combinedCreate) && !/unavailable|taken|another account|in use/i.test(combinedCreate)) {
      console.log(`ℹ️  Project "${projectName}" already exists on this account; deploying update.`);
    } else if (/unavailable|taken|not available|already in use|conflict|8000018/i.test(combinedCreate)) {
      console.warn(`⚠️  Project name "${projectName}" is unavailable on Cloudflare.`);
      return { ok: false, unavailable: true, detail: combinedCreate };
    }
  }

  const deploy = run(
    'npx',
    [
      '--yes',
      'wrangler',
      'pages',
      'deploy',
      DIST_DIR,
      `--project-name=${projectName}`,
      '--branch=main',
      '--commit-dirty=true',
    ],
    { cwd: CLIENT_DIR },
  );

  const combinedDeploy = `${deploy.stdout}\n${deploy.stderr}`;
  if (!deploy.ok) {
    return { ok: false, unavailable: /unavailable|taken|forbidden|not found/i.test(combinedDeploy), detail: combinedDeploy };
  }

  const urlMatch = combinedDeploy.match(/https:\/\/[a-z0-9-]+\.pages\.dev/gi);
  const canonicalUrl = `https://${projectName}.pages.dev`;
  console.log(`✅ Deployed "${projectName}" -> ${canonicalUrl}`);
  if (urlMatch?.length) {
    console.log(`   Preview/Deploy URLs reported: ${Array.from(new Set(urlMatch)).join(', ')}`);
  }
  return { ok: true, projectName, appBaseUrl: canonicalUrl };
}

async function verifyLiveDeployment(baseUrl) {
  console.log(`\n🔍 Running live verification against ${baseUrl}...`);
  const home = await fetch(`${baseUrl}/`);
  if (!home.ok) throw new Error(`Home page check failed (${home.status})`);
  console.log(`  ✓ GET / -> ${home.status}`);

  const health = await fetch(`${baseUrl}/api/health`);
  if (!health.ok) throw new Error(`API health failed (${health.status})`);
  const healthJson = await health.json();
  console.log(`  ✓ GET /api/health -> ${health.status} (runtime: ${healthJson.runtime})`);

  const sessRes = await fetch(`${baseUrl}/api/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      displayName: 'DeployVerifier',
      avatarId: 'wolf-crest',
      preferredTeam: 'wolves',
      safetyBriefingAccepted: true,
    }),
  });
  if (!sessRes.ok) throw new Error(`Auth session check failed (${sessRes.status})`);
  const { token } = await sessRes.json();

  const roomRes = await fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      roomName: 'Deploy Smoke Arena',
      mode: 'duel_1v1',
      teamSize: 1,
      matchDurationSec: 300,
      scoreLimit: 7,
      lootDensity: 'standard',
      missionType: 'eliminations',
      coverMode: 'manual_anchors',
      arenaSafeRadiusMeters: 20,
      inviteTtlMinutes: 10,
      hostConfirmedSafeVenue: true,
    }),
  });
  if (!roomRes.ok) throw new Error(`Create room failed (${roomRes.status})`);
  const { room, invite } = await roomRes.json();
  console.log(`  ✓ POST /api/rooms -> ${invite.inviteUrl} (code ${invite.visibleCode})`);

  // Verify direct SPA deep-link load & refresh on /room/<token> returns 200 HTML, not 404
  const roomPage = await fetch(invite.inviteUrl);
  const roomHtml = await roomPage.text();
  if (!roomPage.ok || !roomHtml.includes('<div id="root">')) {
    throw new Error(`SPA refresh on ${invite.inviteUrl} failed (${roomPage.status})`);
  }
  console.log(`  ✓ GET /room/${invite.token} -> ${roomPage.status} (SPA index served, zero 404)`);

  // Verify revoke invalidates invite
  const revokeRes = await fetch(`${baseUrl}/api/rooms/${room.id}/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: '{}',
  });
  if (!revokeRes.ok) throw new Error(`Revoke failed (${revokeRes.status})`);
  const checkRevoked = await fetch(`${baseUrl}/api/rooms/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: invite.token }),
  });
  if (checkRevoked.status !== 404) {
    throw new Error(`Revoked invite still accepted (${checkRevoked.status})`);
  }
  console.log('  ✓ Invite revocation verified (revoked link rejected safely).');
}

async function main() {
  checkAuth();

  console.log('\n📦 Building production bundles...');
  const build = run('npm', ['run', 'build']);
  if (!build.ok) {
    console.error(build.stdout, build.stderr);
    process.exit(1);
  }

  let deployed = ensureAndDeployProject('shootar');
  if (!deployed.ok) {
    console.log('\n↪️  Falling back to Cloudflare Pages project "playshootar"...');
    deployed = ensureAndDeployProject('playshootar');
  }

  if (!deployed.ok) {
    console.error('❌ Both shootar and playshootar failed to deploy:\n', deployed.detail);
    process.exit(1);
  }

  // Update wrangler.jsonc APP_BASE_URL to match final chosen Pages domain
  const wranglerPath = resolve(CLIENT_DIR, 'wrangler.jsonc');
  const currentWrangler = readFileSync(wranglerPath, 'utf8');
  const updatedWrangler = currentWrangler
    .replace(/"name":\s*"[^"]+"/, `"name": "${deployed.projectName}"`)
    .replace(/"APP_BASE_URL":\s*"[^"]+"/, `"APP_BASE_URL": "${deployed.appBaseUrl}"`);
  writeFileSync(wranglerPath, updatedWrangler, 'utf8');

  await verifyLiveDeployment(deployed.appBaseUrl);

  console.log('\n=========================================');
  console.log(`✅ LIVE DEPLOYMENT COMPLETE`);
  console.log(`   Project:      ${deployed.projectName}`);
  console.log(`   APP_BASE_URL: ${deployed.appBaseUrl}`);
  console.log('=========================================');
}

main().catch((err) => {
  console.error('❌ Deployment verification failed:', err);
  process.exit(1);
});
