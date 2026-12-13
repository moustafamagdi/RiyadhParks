/**
 * RiyadhParks Community API — production entry point.
 * Storage: D1 (env.DB). Auth: Cloudflare Access + exact-email allowlist.
 * This artifact contains no test-only paths; tests inject their own
 * verifier into createApp from tests/harness.mjs.
 */
import { createApp } from './app.js';
import { verifyAccessAdmin } from './auth.js';

const app = createApp({ verifyAdmin: verifyAccessAdmin });

export default {
  fetch: app.fetch,
  scheduled: cleanup,
};

export async function cleanup(event,env) {
  const now=event?.scheduledTime ?? Date.now();
  const limit=(days)=>new Date(now-days*86400000).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate_limits WHERE (ip_hash,bucket) IN (SELECT ip_hash,bucket FROM rate_limits WHERE expires_at<=? LIMIT 5000)').bind(now),
    env.DB.prepare("DELETE FROM submissions WHERE id IN (SELECT id FROM submissions WHERE status='pending' AND submitted_at<=? LIMIT 250)").bind(limit(30)),
    env.DB.prepare('UPDATE admin_revision SET rev=rev+1 WHERE id=1 AND changes()>0'),
    env.DB.prepare("DELETE FROM submissions WHERE id IN (SELECT id FROM submissions WHERE status='rejected' AND decided_at<=? LIMIT 250)").bind(limit(7)),
    env.DB.prepare('UPDATE admin_revision SET rev=rev+1 WHERE id=1 AND changes()>0'),
  ]);
  await env.DB.prepare('DELETE FROM analytics_daily WHERE day < ?').bind(new Date(now+3*3600000-89*86400000).toISOString().slice(0,10)).run();
  if(env.MEMBERS_ENABLED==='true')await env.DB.batch([
    env.DB.prepare('DELETE FROM social_notifications WHERE id IN (SELECT id FROM social_notifications WHERE created_at<=? LIMIT 5000)').bind(now-30*86400000),
    env.DB.prepare('DELETE FROM social_friend_invites WHERE expires_at<=?').bind(now),
    env.DB.prepare('DELETE FROM social_trips WHERE updated_at<=?').bind(now-30*86400000),
    env.DB.prepare('DELETE FROM member_sessions WHERE token_hash IN (SELECT token_hash FROM member_sessions WHERE expires_at<=? LIMIT 5000)').bind(now),
    env.DB.prepare('DELETE FROM member_google_flows WHERE token_hash IN (SELECT token_hash FROM member_google_flows WHERE expires_at<=? LIMIT 5000)').bind(now),
  ]);
}
