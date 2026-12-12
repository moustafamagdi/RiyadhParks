/** Test harness: wires the production app code with a D1 shim and a
 * test-only admin verifier injected HERE (the worker artifact has none). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../worker/app.js';
import { makeD1, loadSchema } from './d1-shim.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(join(here, '../worker/schema.sql'), 'utf8');
export const baseIds = JSON.parse(readFileSync(join(here, '../worker/base-ids.json'), 'utf8'));

export const TEST_TOKEN = 'test-secret-token';

/** A new "worker instance" over the given database (new instance = restart). */
export function makeInstance(db) {
  const sqlite = db || new DatabaseSync(':memory:');
  if (!db) loadSchema({ _db: sqlite }, schema);
  const d1 = makeD1(sqlite);
  const env = {
    DB: d1, COMMUNITY_MODE:'facts', SUBMISSIONS_ENABLED:'true', PRIVACY_NOTICE_URL:'https://notice.example.invalid/privacy.html', RATE_KEY:'only-for-tests-not-a-production-secret',
    SITE_ORIGIN: 'https://moustafamagdi.github.io',
    ADMIN_EMAIL: 'owner@example.com',
    ACCESS_TEAM: 'test-team',
    ACCESS_AUD: 'test-aud',
    BASE_IDS: JSON.stringify(baseIds),
  };
  // Test-only verifier, injected by the harness — NOT part of the shipped worker.
  const verifyAdmin = async (request) =>
    request.headers.get('X-Test-Admin') === TEST_TOKEN ? { email: 'admin@test.local' } : null;
  const app = createApp({ verifyAdmin, verifyVisitor: async()=>true });
  return { app, env, sqlite, d1 };
}

export function req(path, { method = 'GET', body, headers = {}, ip = '203.0.113.10' } = {}) {
  return new Request('http://test.local' + path, {
    method,
    headers: { Origin: 'http://test.local', 'CF-Connecting-IP': ip, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export const adminHeaders = { 'X-Test-Admin': TEST_TOKEN };

export async function call(app, env, path, opts) {
  const res = await app.fetch(req(path, opts), env, {});
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  return { status: res.status, data };
}
