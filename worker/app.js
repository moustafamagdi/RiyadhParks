import {visitPark,visitFields,visitSummary} from './visits.js';
import baseIds from './base-ids.js';
import parkFacts from '../site/park-facts.cjs';
import {handleMemberRequest,rewardStatements,revokeRewards} from './members.js';
const BASE_ID_SET = new Set(baseIds);
/**
 * RiyadhParks Community API — request handling (storage: Cloudflare D1).
 *
 * createApp({ verifyAdmin, verifyVisitor = verifyTurnstile, verifyGoogle }) returns a fetch handler. verifyAdmin(request, env)
 * must resolve to { email } on success or throw/return null on failure — the
 * production wiring (worker.js) injects the Cloudflare Access verifier; tests
 * inject their own. This module contains no test-only paths.
 *
 * Concurrency: all moderation state lives in D1; every multi-write operation is
 * a single D1 batch (transaction). Decisions use an atomic compare-and-swap on
 * the global admin revision, checked by a SQL constraint inside the batch.
 * Any stale write aborts the entire batch, including historical/public side effects.
 */

const REGIONS = ['وسط الرياض', 'شمال الرياض', 'جنوب الرياض', 'شرق الرياض', 'غرب الرياض'];
const FEATURE_KEYS = ['walking','kids','cycling','sports','water','restrooms','parking','food','accessible','fenced','rubber'];
const SHADES = ['present','full','partial','none'];
const SURFACES = ['sand', 'rubber'];
// Fields a correction/admin edit may change. Legacy Google fields (rating, reviews,
// liveReviews) are deliberately excluded: curated data never overwrites them.
const EDITABLE_FIELDS = ['name','district','region','lat','lng','hours24','hoursText','hoursSource','hoursVerifiedOn','isFree','feeText','familyFriendly','features','description','mapUrl','fenced','surface','shade','nameEn','districtEn','descriptionEn','hoursTextEn','feeTextEn'];
const RIYADH_BBOX = { latMin: 23.9, latMax: 25.3, lngMin: 46.0, lngMax: 47.6 };
const MAX_BODY = 8192;
const RL_HOUR = 5, RL_DAY = 20;
const nameCorrectionsOpen=env=>env.SUBMISSIONS_ENABLED==='true'&&['facts','complete'].includes(env.COMMUNITY_MODE)&&/^https:\/\/[a-z0-9.-]+\/[a-z0-9/_-]+[.]html$/i.test(env.PRIVACY_NOTICE_URL||'');

export function createApp({ verifyAdmin, verifyVisitor = verifyTurnstile, verifyGoogle }) {
  return { fetch: (request, env, ctx) => handleRequest(request, env, ctx, verifyAdmin, verifyVisitor, verifyGoogle) };
}

async function handleRequest(request, env, ctx, verifyAdmin, verifyVisitor, verifyGoogle) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/' && ['GET','HEAD'].includes(request.method)) return Response.redirect(new URL('/admin'+url.search,url),302);
  const cors = path.startsWith('/api/admin/') || path === '/admin' || path.startsWith('/admin/') ? {} : corsHeaders(env);

  const adminPath = path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/admin/');
  const origin = request.headers.get('Origin');
  const community = ['facts','complete'].includes(env.COMMUNITY_MODE);
  if (!community && (path === '/api/submissions' || path === '/api/admin/submissions' || path.startsWith('/api/admin/submissions/'))) return json({ok:false,error:'not_found'},404,cors);
  if (adminPath && !['GET','HEAD'].includes(request.method) && origin !== url.origin) return deny({});
  if (path === '/api/submissions' && origin !== env.SITE_ORIGIN && origin !== url.origin) return deny(cors);
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const admin = async () => {
    try {
      const identity = await verifyAdmin(request, env);
      if (!identity || !identity.email) return null;
      return {email: 'owner'};
    } catch { return null; }
  };

  try {
    if(path.startsWith('/api/member/'))return await handleMemberRequest(request,env,{verifyVisitor,createSubmission,hashIp,verifyGoogle});
    if (path === '/api/admin/capabilities' && request.method === 'GET') {
      if (!(await admin())) return deny(cors);
      return json({ok:true,community},200,cors);
    }
    if(path==='/api/admin/visit-answers'&&request.method==='GET'){if(!(await admin()))return deny(cors);return json(await visitSummary(env),200,cors);}
    if (path === '/api/admin/analytics' && request.method === 'GET') {
      if (!(await admin())) return deny(cors);
      return json(await analyticsReport(env,url.searchParams.get('days')),200,cors);
    }
    if (path === '/api/analytics/events' && request.method === 'POST') {
      if (origin !== env.SITE_ORIGIN && origin !== url.origin) return deny(cors);
      return await recordAnalytics(request,env,cors);
    }
    if (path === '/admin' || path.startsWith('/admin/')) {
      if (!(await admin())) return deny({});
      if (!env.ASSETS) return json({ok:false,error:'unavailable'}, 503);
      const assets = new Map([['/admin','/index.html'],['/admin/index.html','/index.html'],['/admin/parks-base.json','/parks-base.json'],['/admin/dashboard.js','/dashboard.js'],['/admin/style.css','/style.css'],['/admin/icons.js','/icons.js']]);
      assets.set('/admin/location-picker.js','/location-picker.js');
      for(const file of ['ui.js','ui.css','locale-en.js','maps.js'])assets.set('/admin/'+file,'/'+file);
      for (const file of ['leaflet.js','leaflet.css','images/marker-icon.png','images/marker-icon-2x.png','images/marker-shadow.png','images/layers.png','images/layers-2x.png']) assets.set('/admin/vendor/leaflet/'+file,'/vendor/leaflet/'+file);
      const target = assets.get(path);
      if (!target || request.method !== 'GET') return json({ok:false,error:'not_found'},404);
      const asset = await env.ASSETS.fetch(new Request(new URL(target, url)));
      const h = new Headers(asset.headers);
      h.set('Cache-Control','no-store'); h.set('X-Content-Type-Options','nosniff'); h.set('Referrer-Policy','no-referrer');
      h.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://services.arcgisonline.com; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      return new Response(asset.body,{ status: asset.status, headers:h });
    }
    if (path === '/api/public/overlay' && request.method === 'GET') {
      return json(await publicOverlay(env), 200, cors, { 'Cache-Control': 'no-store' });
    }
    const reviewPath = path.match(/^\/api\/public\/reviews\/([a-z0-9-]+)$/);
    if (reviewPath && env.COMMUNITY_MODE==='complete' && request.method === 'GET') {
      const { results } = await env.DB.prepare("SELECT 'زائر' AS author,rating,text FROM reviews WHERE park_id=? ORDER BY ts DESC,id DESC LIMIT 20").bind(reviewPath[1]).all();
      return json({ ok: true, reviews: results }, 200, cors);
    }
    if (path === '/api/submissions' && request.method === 'POST') {
      if (env.SUBMISSIONS_ENABLED !== 'true' || !/^https:\/\/[a-z0-9.-]+\/[a-z0-9/_-]+[.]html$/i.test(env.PRIVACY_NOTICE_URL || '')) return json({ok:false,error:'submissions_disabled'},503,cors);
      const result = await createSubmission(request, env, verifyVisitor);
      return json(result, result.ok ? 202 : result.error==='rate_limited' ? 429 : 400, cors);
    }
    if (path === '/api/admin/overview' && request.method === 'GET') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await adminOverview(env), 200, cors);
    }
    if (path === '/api/admin/submissions' && request.method === 'GET') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await listSubmissions(env, url.searchParams.get('status') || 'pending'), 200, cors);
    }
    const decision = path.match(/^\/api\/admin\/submissions\/([\w-]+)\/decision$/);
    if (decision && request.method === 'POST') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await decideSubmission(request, env, decision[1], a.email), 200, cors);
    }
    if (path === '/api/admin/parks' && request.method === 'POST') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await adminCreatePark(request, env, a.email), 200, cors);
    }
    const parkEdit = path.match(/^\/api\/admin\/parks\/([\w-]+)$/);
    if (parkEdit && request.method === 'PUT') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await adminEditPark(request, env, parkEdit[1], a.email), 200, cors);
    }
    const parkRedact = path.match(/^\/api\/admin\/parks\/([\w-]+)\/redact$/);
    if (parkRedact && request.method === 'POST') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await redactParkField(request, env, parkRedact[1], a.email), 200, cors);
    }
    if (path === '/api/admin/reviews/erase' && request.method === 'POST' && community) {
      const a=await admin(); if (!a) return deny(cors);
      return json(await eraseReview(request,env,a.email),200,cors);
    }
    if (path === '/api/admin/history' && request.method === 'GET') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await listHistory(env, +(url.searchParams.get('limit') || 50)), 200, cors);
    }
    if (path === '/api/admin/rollback' && request.method === 'POST') {
      const a = await admin(); if (!a) return deny(cors);
      return json(await rollback(request, env, a.email), 200, cors);
    }
    return json({ ok: false, error: 'not_found' }, 404, cors);
  } catch (err) {
    if (String(err?.message).includes('stale_admin_revision')) return json({ ok: false, error: 'stale_change' }, 409, cors);
    console.error("RiyadhParks request failed", request.method, adminPath ? "admin" : "public");
    return json({ ok: false, error: 'internal' }, 500, cors);
  }
}

function deny(cors) {
  return json({ ok: false, error: 'forbidden' }, 403, cors);
}

/* ---------------- public read model ---------------- */

async function publicOverlay(env) {
  const [rev, ovRows, addedRows, reviewRows] = await env.DB.batch([
    env.DB.prepare('SELECT rev FROM admin_revision WHERE id=1'),
    env.DB.prepare('SELECT park_id, field, value FROM overrides'),
    env.DB.prepare('SELECT id, data FROM added_parks ORDER BY created_at'),
    env.DB.prepare(env.COMMUNITY_MODE==='complete' ? 'SELECT park_id, COUNT(*) AS n, ROUND(AVG(rating),1) AS avg FROM reviews GROUP BY park_id' : 'SELECT NULL WHERE 0'),
  ]);
  const overrides = Object.create(null);
  for (const r of ovRows.results) {
    (overrides[r.park_id] ||= {})[r.field] = JSON.parse(r.value);
  }
  return { ok: true, version: rev.results[0].rev, overrides, nameCorrectionsEnabled:nameCorrectionsOpen(env),
    addedParks: addedRows.results.map(r => ({ id: r.id, ...JSON.parse(r.data) })), visitorRatings: Object.fromEntries(reviewRows.results.map(x=>[x.park_id,{count:x.n,avg:x.avg}])) };

}

/* ---------------- visitor submissions ---------------- */

function analyticsDay(timestamp=Date.now()) {
  return new Date(timestamp+3*3600000).toISOString().slice(0,10); // Riyadh UTC+3
}
async function recordAnalytics(request,env,cors) {
  const body=await readJson(request);
  if (!body || Object.keys(body).some(k=>!['parkId','event'].includes(k)) || !['park_open','directions_click'].includes(body.event)) return json(bad('bad_event'),400,cors);
  const parkId=cleanId(body.parkId);
  if (!parkId || !(await parkExists(env,BASE_ID_SET,parkId))) return json(bad('unknown_park'),400,cors);
  // A separate short-lived anti-abuse bucket; never share the submission quota.
  const now=Date.now(),hour=Math.floor(now/3600000),hash=await hashIp(request,env);
  const rate=await env.DB.prepare('INSERT INTO rate_limits (ip_hash,bucket,count,expires_at) VALUES (?,?,1,?) ON CONFLICT(ip_hash,bucket) DO UPDATE SET count=MIN(count+1,121) RETURNING count').bind(hash,'analytics:'+hour,(hour+1)*3600000).first();
  if(rate.count>120)return json(bad('rate_limited'),429,cors,{'Retry-After':'3600'});
  await env.DB.prepare('INSERT INTO analytics_daily(day,park_id,event,count) VALUES (?,?,?,1) ON CONFLICT(day,park_id,event) DO UPDATE SET count=count+1').bind(analyticsDay(now),parkId,body.event).run();
  return json({ok:true},202,cors);
}
async function analyticsReport(env,requestedDays) {
  const days=[7,30,90].includes(Number(requestedDays))?Number(requestedDays):30;
  const from=analyticsDay(Date.now()-(days-1)*86400000),through=analyticsDay();
  const totals="SUM(CASE WHEN event='park_open' THEN count ELSE 0 END) AS opens,SUM(CASE WHEN event='directions_click' THEN count ELSE 0 END) AS directions";
  const results=await env.DB.batch([
    env.DB.prepare(`SELECT ${totals} FROM analytics_daily WHERE day BETWEEN ? AND ?`).bind(from,through),
    env.DB.prepare(`SELECT park_id AS parkId,${totals} FROM analytics_daily WHERE day BETWEEN ? AND ? GROUP BY park_id ORDER BY opens DESC,directions DESC,park_id LIMIT 1000`).bind(from,through),
    env.DB.prepare(`SELECT day,${totals} FROM analytics_daily WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day`).bind(from,through),
  ]);
  const total=results[0].results[0];
  return {ok:true,days,from,through,timeZone:'Asia/Riyadh',totals:{opens:total.opens||0,directions:total.directions||0},parks:results[1].results,daily:results[2].results};
}

async function createSubmission(request, env, verifyVisitor, member=null) {
  const body = await readJson(request);
  if (!body) return { ok: false, error: 'invalid_json' };

  // Honeypot: real visitors never fill this.
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return { ok: true, id: null }; // silently drop bots
  }

  if (!(['correction','new_park'].includes(body.type) || (env.COMMUNITY_MODE==='complete' && body.type==='review')) || Object.keys(body).some(k=>!['type','parkId','fields','park','website','challenge','rating','text'].includes(k))) return bad('unsupported_type');
  const baseIds = baseIdSet(env);
  let type, parkId = null, payload;

  if (body.type === 'correction') {
    parkId = cleanId(body.parkId);
    if (!parkId || !(await parkExists(env, baseIds, parkId))) return bad('unknown_park');
    if (!body.fields || typeof body.fields!=='object' || Array.isArray(body.fields)) return bad('no_fields');
    const fields={};
    if (Object.hasOwn(body.fields,'name')||Object.hasOwn(body.fields,'nameEn')) {
      if(!nameCorrectionsOpen(env)||Object.keys(body.fields).some(k=>!['name','nameEn'].includes(k)))return bad('unsupported_field');
      const name=publicParkLabel(body.fields.name);
      const english=Object.hasOwn(body.fields,'nameEn')?publicParkLabel(body.fields.nameEn):null;
      if(!name||(Object.hasOwn(body.fields,'nameEn')&&!english))return bad('invalid_park_label');
      fields.name=name;
      if(english)fields.nameEn=english;
    } else {
      for (const [k,v] of Object.entries(body.fields)) {
        if (['isFree','hours24','fenced'].includes(k) && typeof v==='boolean') fields[k]=v;
        else if (k==='shade' && SHADES.includes(v)) fields[k]=v;
        else if (k==='surface' && ['sand','rubber'].includes(v)) fields[k]=v;
        else if (k==='feeSar' && Number.isInteger(v) && v>=1 && v<=500) { fields.feeText=`${v} ريال`; fields.isFree=false; }
        else return bad('unsupported_field');
      }
      if (!Object.keys(fields).length || ('isFree' in body.fields && 'feeSar' in body.fields)) return bad('no_fields');
      if (fields.isFree===true) fields.feeText='دخول مجاني';
      if (body.fields.isFree===false) fields.feeText='دخول برسوم، القيمة غير مؤكدة';
      if (fields.hours24===true) fields.hoursText='مفتوحة 24 ساعة';
      if (fields.hours24===false) fields.hoursText='المواعيد غير مؤكدة';
    }
    type='correction';payload={fields};
  } else if (body.type==='new_park') {
    const raw=body.park;
    if (!raw || typeof raw!=='object' || Array.isArray(raw)||Object.keys(raw).some(k=>!['name','district','region','lat','lng'].includes(k))) return bad('unsupported_field');
    const park={};
    for (const k of ['name','district','region','lat','lng']) {
      const v=raw[k];
      if (['name','district'].includes(k) && (typeof v!=='string'||!/^([\p{L}\p{M}0-9٠-٩ -]+)$/u.test(v.trim())||v.length>(k==='name'?70:55)||!/[\p{L}]/u.test(v)||/[0-9٠-٩]{6,}/.test(v))) return bad('invalid_park_label');
      const result=validateField(k,v);
      if(!result.ok)return bad(result.error);
      park[k]=['lat','lng'].includes(k)?Math.round(result.value*1e4)/1e4:result.value;
    }
    type='new_park';payload={park};
  } else if (body.type === 'review') {
    parkId = cleanId(body.parkId);
    if (!parkId || !(await parkExists(env, baseIds, parkId))) return { ok: false, error: 'unknown_park' };
    const rating = body.rating;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: 'bad_rating' };
    const text = body.text === undefined || body.text === '' ? '' : cleanText(body.text, 300);
    if (text===null || (text && text.length < 10)) return { ok: false, error: 'bad_text' };
    if (/https?:\/\/|www\./i.test(text)) return { ok: false, error: 'links_not_allowed' };
    if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:[+٠-٩۰-۹\d][\s().-]*){8,}/iu.test(text)) return bad('personal_data');
    type = 'review'; payload = { rating, text };
  } else {
    return { ok: false, error: 'bad_type' };
  }

  if (!(await verifyVisitor(body.challenge, env))) return bad('challenge_required');
  const rl = await rateLimit(env, request);
  if (!rl.ok) return { ok:false,error:'rate_limited',retryAfterMinutes:rl.retryAfterMinutes };
  const id = 'sub-' + crypto.randomUUID();
  const insertion=env.DB.prepare(
    "INSERT INTO submissions (id,type,park_id,payload,status,submitted_at) SELECT ?,?,?,?,'pending',? WHERE (SELECT COUNT(*) FROM submissions WHERE status='pending')<100"
  ).bind(id,type,parkId,JSON.stringify(payload),new Date().toISOString());
  const statements=[insertion];
  if(member)statements.push(env.DB.prepare('INSERT INTO member_submissions(submission_id,member_id) SELECT id,? FROM submissions WHERE id=?').bind(member.id,id));
  const [result]=await env.DB.batch(statements);
  return result.meta.changes===1 ? {ok:true,id,...(member?{linked:true}:{})} : bad('queue_full');
}

/* ---------------- admin ---------------- */

async function adminOverview(env) {
  const counts = await env.DB.prepare(
    `SELECT
       SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending,
       SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) AS approved,
       SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) AS rejected
     FROM submissions`
  ).first();
  const edited = await env.DB.prepare('SELECT COUNT(DISTINCT park_id) AS n FROM overrides').first();
  const added = await env.DB.prepare('SELECT COUNT(*) AS n FROM added_parks').first();
  const reviews = await env.DB.prepare('SELECT COUNT(*) AS n FROM reviews').first();
  const hist = await env.DB.prepare('SELECT COUNT(*) AS n FROM history').first();
  return {
    ok: true,
    pending: counts.pending || 0, approved: counts.approved || 0, rejected: counts.rejected || 0,
    historyEntries: hist.n, editedParks: edited.n, addedParks: added.n, visitorReviews: reviews.n,
  };
}

async function listSubmissions(env, status) {
  if (!['pending', 'approved', 'rejected'].includes(status)) status = 'pending';
  const rows = await env.DB.prepare(
    `SELECT id, type, park_id, payload, status, note, submitted_at, decided_at, approved_target FROM submissions WHERE status = ? AND (type IN ('correction','new_park') OR (?='complete' AND type='review')) ORDER BY submitted_at ASC, id ASC LIMIT 100`
  ).bind(status,env.COMMUNITY_MODE).all();
  // Only moderation fields are selected; rate-limit counters are separate.
  const submissions = rows.results.map(r => {
    const p = JSON.parse(r.payload);
    const out = { id: r.id, type: r.type, parkId: r.park_id, status: r.status, note: r.note, submittedAt: r.submitted_at, decidedAt: r.decided_at, approvedTarget: r.approved_target };
    if (r.type === 'correction'){out.fields=p.fields||{};if(p.visitQuestion)out.visit={question:p.visitQuestion,answer:p.visitAnswer};}
    else if (r.type==='new_park') out.park=p.park||null;
    else {out.rating=p.rating;out.text=p.text;out.author='زائر';}
    return out;
  });
  return { ok: true, status, submissions };
}

async function decideSubmission(request, env, id, actor) {
  const body = await readJson(request);
  if (!body || !['approve', 'reject'].includes(body.decision)) return { ok: false, error: 'bad_decision' };
  const rev = await revision(env);
  if (body.version != null && body.version !== rev) return bad('stale_change');
  const rec = await env.DB.prepare('SELECT * FROM submissions WHERE id = ?').bind(id).first();
  if (!rec || !(['correction','new_park'].includes(rec.type) || (env.COMMUNITY_MODE==='complete' && rec.type==='review'))) return { ok: false, error: 'not_found' };
  if (rec.status !== 'pending') return bad('already_decided');
  if (body.nameReview !== undefined && (body.decision !== 'approve' || rec.type !== 'correction')) return bad('bad_name_review');
  if (body.location !== undefined && (body.decision !== 'approve' || rec.type !== 'new_park' || !body.location || typeof body.location !== 'object' || Array.isArray(body.location) || Object.keys(body.location).some(k => !['lat','lng'].includes(k)) || !['lat','lng'].every(k => validateField(k,body.location[k]).ok))) return bad('bad_location');

  if (body.decision === 'reject') {
    const now = new Date().toISOString();
    const note = '';
    // Atomic claim: only one concurrent decision can flip pending -> rejected.
    const r = await commit(env, rev, [
      env.DB.prepare("UPDATE submissions SET status='rejected', note=?, decided_at=? WHERE id=? AND status='pending'").bind(note, now, id),
      env.DB.prepare("INSERT INTO history (ts, actor, kind, target, summary, ref_id, before_json, after_json) SELECT ?, ?, 'submission-reject', id, ?, id, json_object('status','pending'), json_object('status','rejected') FROM submissions WHERE id=? AND status='rejected' AND decided_at=?").bind(now, actor, summarize(rec.type, rec.park_id, rec.payload), id, now),
    ]);
    if (r[0].meta.changes === 0) return { ok: false, error: 'already_decided', status: rec.status };
    return { ok: true, status: 'rejected' };
  }

  // approve — validate everything BEFORE touching state
  const payload = JSON.parse(rec.payload);
  const newerVisit = payload.visitQuestion ? {
    sql: `SELECT 1 FROM visit_answers newer JOIN submissions s ON s.id=newer.submission_id
      WHERE newer.park_id=? AND newer.question=? AND newer.submitted_at>? AND s.status='approved'
      AND NOT EXISTS(SELECT 1 FROM history h WHERE h.kind='submission-approve' AND h.ref_id=s.id AND h.reverted=1)`,
    args: [rec.park_id,payload.visitQuestion,rec.submitted_at],
  } : null;
  if (newerVisit && await env.DB.prepare(newerVisit.sql+' LIMIT 1').bind(...newerVisit.args).first()) return bad('visit_answer_superseded');
  if (rec.park_id && !(await parkExists(env, baseIdSet(env), rec.park_id))) return bad('unknown_park');
  let statements, target, beforeJson, afterJson, approvedTarget = null;
  const now = new Date().toISOString();

  if (rec.type === 'correction') {
    const fields = payload.visitQuestion?visitFields(await visitPark(env,rec.park_id),payload.visitQuestion,payload.visitAnswer):payload.fields; // Rebase facility answers on current amenities before approval.
    const checked = {};
    for (const [k, v] of Object.entries(fields)) {
      if (!EDITABLE_FIELDS.includes(k)) return { ok: false, error: 'field_not_editable', field: k };
      const c = validateField(k, v);
      if (!c.ok) return { ok: false, error: c.error, field: k };
      checked[k] = c.value;
    }
    if (Object.keys(checked).length === 0) return { ok: false, error: 'no_fields' };
    if(Object.hasOwn(checked,'name')||Object.hasOwn(checked,'nameEn')){
      const park=await visitPark(env,rec.park_id);
      if(!park)return bad('unknown_park');
      const nameKey=value=>String(value??'').normalize('NFKC').trim().replace(/ +/g,' ');
      const arabicChanged=Object.hasOwn(checked,'name')&&nameKey(checked.name)!==nameKey(park.name);
      const hasEnglish=Object.hasOwn(checked,'nameEn');
      if(body.nameReview!==undefined){
        const review=body.nameReview;
        if(hasEnglish||!review||typeof review!=='object'||Array.isArray(review))return bad('bad_name_review');
        if(review.mode==='replace'&&Object.keys(review).every(k=>k==='mode'||k==='nameEn')){
          const label=publicParkLabel(review.nameEn);
          if(!label||!/\p{Script=Latin}/u.test(label))return bad('bad_name_review');
          checked.nameEn=label;
        }else if(review.mode==='keep'&&Object.keys(review).length===1){
          if(arabicChanged&&!nameKey(park.nameEn))return bad('name_review_required');
        }else return bad('bad_name_review');
      }else if(!hasEnglish&&arabicChanged)return bad('name_review_required');
      if(!arabicChanged)delete checked.name;
      if(Object.hasOwn(checked,'nameEn')&&nameKey(checked.nameEn)===nameKey(park.nameEn))delete checked.nameEn;
      if(Object.keys(checked).length===0)return bad('name_unchanged');
      await preserveParkNames(env,rec.park_id,checked,park);
    }else if(body.nameReview!==undefined)return bad('bad_name_review');
    const added = await env.DB.prepare('SELECT data FROM added_parks WHERE id=?').bind(rec.park_id).first();
    const before = added ? JSON.parse(added.data) : await getOverride(env, rec.park_id);
    clearStaleHoursEvidence(checked);
    const after = { ...before, ...checked };
    statements = added ? [env.DB.prepare('UPDATE added_parks SET data=? WHERE id=?').bind(JSON.stringify(after), rec.park_id)] : buildOverrideStatements(env, rec.park_id, after);
    target = rec.park_id;
    beforeJson = JSON.stringify(before); afterJson = JSON.stringify(after);
  } else if (rec.type === 'new_park') {
    const draft = { ...payload.park, ...(body.location || {}) };
    const park = {};
    for (const [k, v] of Object.entries(draft)) {
      if (!EDITABLE_FIELDS.includes(k)) continue;
      const c = validateField(k, v);
      if (!c.ok) return { ok: false, error: c.error, field: k };
      park[k] = c.value;
    }
    if (['name','district','region','lat','lng'].some(k => !(k in park))) return bad('missing_park_fields');
    park.id = 'community-' + crypto.randomUUID();
    park.addedByCommunity = true;
    statements = [env.DB.prepare('INSERT INTO added_parks (id, data, created_at) VALUES (?, ?, ?)').bind(park.id, JSON.stringify(park), now)];
    target = park.id; approvedTarget = park.id;
    beforeJson = null; afterJson = JSON.stringify(park);
  } else { // review
    const review = { id: 'vr-' + crypto.randomUUID(), author: 'زائر', rating: payload.rating, text: payload.text, ts: rec.submitted_at };
    statements = [env.DB.prepare('INSERT INTO reviews (id, park_id, author, rating, text, ts) VALUES (?, ?, ?, ?, ?, ?)').bind(review.id, rec.park_id, review.author, review.rating, review.text, review.ts)];
    target = rec.park_id; approvedTarget = review.id;
    beforeJson = null; afterJson = JSON.stringify({id:review.id,rating:review.rating});
  }

  // One transaction: claim the decision atomically + apply side effects + history.
  // If a concurrent decision already claimed it, the whole batch rolls back.
  const claim = env.DB.prepare(
    "UPDATE submissions SET status='approved', note=?, decided_at=?, approved_target=?, payload='{}' WHERE id=? AND status='pending'"
  ).bind('', now, approvedTarget, id);
  const hist = env.DB.prepare(
    "INSERT INTO history (ts, actor, kind, target, summary, ref_id, before_json, after_json) VALUES (?, ?, 'submission-approve', ?, ?, ?, ?, ?)"
  ).bind(now, actor, target, summarize(rec.type, rec.park_id, rec.payload), id, beforeJson, afterJson);
  // Recheck in the write transaction before any park, history, or reward side effects.
  const freshness = newerVisit ? [env.DB.prepare(
    `INSERT INTO transaction_guard(ok) SELECT CASE WHEN EXISTS(${newerVisit.sql}) THEN 0 ELSE 1 END`
  ).bind(...newerVisit.args)] : [];
  const results = await commit(env, rev, [...freshness,claim, ...statements, hist,...rewardStatements(env,rec,payload,target)]);
  if (results[freshness.length].meta.changes === 0) return { ok: false, error: 'already_decided', status: rec.status };
  return { ok: true, status: 'approved', target };
}

async function adminEditPark(request, env, parkId, actor) {
  const body = await readJson(request);
  if (!body?.fields || typeof body.fields !== 'object' || Array.isArray(body.fields)) return { ok: false, error: 'no_fields' };
  const rev = await revision(env);
  if (body.version != null && body.version !== rev) return bad('stale_change');
  if (!(await parkExists(env, baseIdSet(env), parkId))) return { ok: false, error: 'unknown_park' };

  const checked = {};
  for (const [k, v] of Object.entries(body.fields)) {
    if (!EDITABLE_FIELDS.includes(k)) return { ok: false, error: 'field_not_editable', field: k };
    const c = validateField(k, v);
    if (!c.ok) return { ok: false, error: c.error, field: k };
    checked[k] = c.value;
  }
  if (Object.keys(checked).length === 0) return { ok: false, error: 'no_fields' };
  if(Object.hasOwn(checked,'name')||Object.hasOwn(checked,'nameEn')) await preserveParkNames(env,parkId,checked);
  clearStaleHoursEvidence(checked);

  const now = new Date().toISOString();
  const addedRow = await env.DB.prepare('SELECT data FROM added_parks WHERE id = ?').bind(parkId).first();
  let before, after, statements;
  if (addedRow) {
    before = JSON.parse(addedRow.data);
    after = { ...before, ...checked };
    statements = [env.DB.prepare('UPDATE added_parks SET data = ? WHERE id = ?').bind(JSON.stringify(after), parkId)];
  } else {
    before = await getOverride(env, parkId);
    after = { ...before, ...checked };
    statements = buildOverrideStatements(env, parkId, after);
  }
  const hist = env.DB.prepare(
    "INSERT INTO history (ts, actor, kind, target, summary, ref_id, before_json, after_json) VALUES (?, ?, 'park-edit', ?, ?, NULL, ?, ?)"
  ).bind(now, actor, parkId, 'تعديل مباشر: ' + (after.name || parkId), JSON.stringify(before), JSON.stringify(after));
  await commit(env, rev, [...statements, hist]);
  return { ok: true, parkId, park: after };
}

async function adminCreatePark(request, env, actor) {
  const body = await readJson(request);
  const raw = (body && typeof body.park === 'object') ? body.park : null;
  if (!raw) return { ok: false, error: 'no_park' };
  const park = {};
  for (const k of ['name', 'district', 'region', 'lat', 'lng']) {
    const c = validateField(k, raw[k]);
    if (!c.ok) return { ok: false, error: c.error, field: k };
    park[k] = c.value;
  }
  for (const k of EDITABLE_FIELDS) {
    if (k in park || raw[k] === undefined || raw[k] === null) continue;
    const c = validateField(k, raw[k]);
    if (!c.ok) return { ok: false, error: c.error, field: k };
    park[k] = c.value;
  }
  if (park.lat < RIYADH_BBOX.latMin || park.lat > RIYADH_BBOX.latMax ||
      park.lng < RIYADH_BBOX.lngMin || park.lng > RIYADH_BBOX.lngMax) {
    return { ok: false, error: 'outside_riyadh' };
  }
  park.id = 'admin-' + crypto.randomUUID();
  park.addedByAdmin = true;
  const now = new Date().toISOString();
  await commit(env, await revision(env), [
    env.DB.prepare('INSERT INTO added_parks (id, data, created_at) VALUES (?, ?, ?)').bind(park.id, JSON.stringify(park), now),
    env.DB.prepare("INSERT INTO history (ts, actor, kind, target, summary, ref_id, before_json, after_json) VALUES (?, ?, 'park-add', ?, ?, NULL, NULL, ?)").bind(now, actor, park.id, 'إضافة حديقة: ' + park.name, JSON.stringify(park)),
  ]);
  return { ok: true, park };
}

/* Owner-only redaction for personal data accidentally approved into a park label.
 * Flow: correct the live field first (normal edit), then redact the exact string
 * from history snapshots. Redacted history rows can no longer be rolled back and
 * fail closed via the existing rollback_conflict check. The value is never stored
 * in the new audit row. Restore backups (D1 Time Travel, 7 days on Free) may still
 * hold the value until the window rolls off; replay redaction after any restore. */
async function redactParkField(request, env, parkId, actor) {
  const body = await readJson(request);
  const field = body && body.field;
  const value = body && body.value;
  if (!EDITABLE_FIELDS.includes(field)) return bad('field_not_redactable');
  if (typeof value !== 'string' || value.length < 2 || value.length > 200) return bad('bad_value');

  const rev = await revision(env);
  const added = await env.DB.prepare('SELECT data FROM added_parks WHERE id = ?').bind(parkId).first();
  const live = added ? JSON.parse(added.data) : await getOverride(env, parkId);
  const liveFields={...live};
  delete liveFields.searchAliases;
  if (JSON.stringify(liveFields).includes(value)) return bad('still_present');
  const aliasUpdates=[];
  if(field==='name'||field==='nameEn'){
    const park=await visitPark(env,parkId),aliases=park?.searchAliases||[];
    if ([park?.name,park?.nameEn].some(name=>typeof name==='string'&&name.includes(value))) return bad('still_present');
    const retained=aliases.filter(name=>!name.includes(value));
    if(retained.length!==aliases.length){
      const after={...live,searchAliases:retained};
      if(added)aliasUpdates.push(env.DB.prepare('UPDATE added_parks SET data=? WHERE id=?').bind(JSON.stringify(after),parkId));
      else aliasUpdates.push(...buildOverrideStatements(env,parkId,after));
    }
  }

  const rows = await env.DB.prepare('SELECT seq, summary, before_json, after_json FROM history WHERE target = ?').bind(parkId).all();
  const variants = [value, JSON.stringify(value).slice(1, -1)];
  const scrub = (s) => {
    if (typeof s !== 'string') return s;
    for (const v of new Set(variants)) s = s.split(v).join('\u2039\u0645\u062d\u0630\u0648\u0641\u203a');
    return s;
  };
  const updates = [];
  for (const r of rows.results || []) {
    const before = [r.summary, r.before_json, r.after_json];
    const after = before.map(scrub);
    if (after.some((x, i) => x !== before[i])) {
      updates.push(env.DB.prepare('UPDATE history SET summary=?, before_json=?, after_json=? WHERE seq=?').bind(...after, r.seq));
    }
  }
  if (updates.length === 0&&!aliasUpdates.length) return { ok: true, redactedRows: 0 };
  const now = new Date().toISOString();
  const audit = env.DB.prepare("INSERT INTO history (ts, actor, kind, target, summary, ref_id, before_json, after_json) VALUES (?, ?, 'redact', ?, ?, NULL, NULL, NULL)").bind(now, actor, parkId, 'تنقيح ' + updates.length + ' سجلًا من محتوى منقّح');
  await commit(env, rev, [...aliasUpdates, ...updates, audit]);
  return { ok: true, redactedRows: updates.length, ...(aliasUpdates.length?{aliasesRedacted:true}:{}) };
}

/* ---------------- history & rollback ---------------- */

async function listHistory(env, limit) {
  limit = Math.min(Math.max(1, limit || 50), 200);
  const rows = await env.DB.prepare(
    'SELECT seq, ts, actor, kind, target, summary, ref_id, before_json, after_json, reverted FROM history ORDER BY seq DESC LIMIT ?'
  ).bind(limit).all();
  const entries = rows.results.map(r => ({
    seq: r.seq, ts: r.ts, actor: r.actor, kind: r.kind, target: r.target, summary: r.summary,
    refId: r.ref_id, reverted: !!r.reverted,
    before: r.before_json ? JSON.parse(r.before_json) : null,
    after: r.after_json ? JSON.parse(r.after_json) : null,
  }));
  return { ok: true, entries };
}

async function rollback(request, env, actor) {
  const body = await readJson(request);
  const seq = Number(body && body.seq);
  if (!Number.isInteger(seq) || seq < 1) return { ok: false, error: 'bad_seq' };
  const rev = await revision(env);
  const entry = await env.DB.prepare('SELECT * FROM history WHERE seq = ?').bind(seq).first();
  if (!entry) return { ok: false, error: 'not_found' };
  if (entry.reverted) return bad('already_reverted');
  if ([entry.before_json,entry.after_json].some(x=>x?.includes('‹محذوف›'))) return bad('rollback_conflict');
  if (!['park-edit', 'park-add', 'submission-approve'].includes(entry.kind)) {
    return { ok: false, error: 'not_revertable', kind: entry.kind };
  }
  const before = entry.before_json ? JSON.parse(entry.before_json) : null;
  const after = entry.after_json ? JSON.parse(entry.after_json) : null;

  let undoStatements;
  const isReview = entry.kind === 'submission-approve' && after?.id?.startsWith('vr-');
  const removesPark = entry.kind === 'park-add' || (entry.kind === 'submission-approve' && before === null && after?.id === entry.target);
  const added = await env.DB.prepare('SELECT data FROM added_parks WHERE id=?').bind(entry.target).first();
  if (isReview) {
    undoStatements = [env.DB.prepare('DELETE FROM reviews WHERE id=?').bind(after.id),env.DB.prepare("UPDATE submissions SET payload='{}',note='' WHERE id=?").bind(entry.ref_id),env.DB.prepare("UPDATE history SET before_json=NULL,after_json=json_object('id',?) WHERE ref_id=? AND kind='submission-approve'").bind(after.id,entry.ref_id)];
  } else {
    const onward = await env.DB.prepare(`SELECT 1 AS newer FROM history
      WHERE target=? AND seq>? AND reverted=0 AND (kind IN ('park-edit','park-add') OR
        (kind='submission-approve' AND COALESCE(json_extract(after_json,'$.id'),'') NOT LIKE 'vr-%')) LIMIT 1`).bind(entry.target,seq).first();
    if (onward) return bad('rollback_conflict');
    const current = added ? JSON.parse(added.data) : await getOverride(env, entry.target);
    const equal = (x, y) => JSON.stringify(Object.entries(x || {}).sort()) === JSON.stringify(Object.entries(y || {}).sort());
    // Preserve any newer park edits; undo them first rather than overwrite them.
    if (!equal(current, after)) return bad('rollback_conflict');
    if (removesPark) {
      const dependent = await env.DB.prepare('SELECT 1 AS exists_review FROM reviews WHERE park_id=? LIMIT 1').bind(entry.target).first();
      if (dependent) return bad('rollback_has_reviews');
      undoStatements = [env.DB.prepare('DELETE FROM added_parks WHERE id=?').bind(entry.target)];
    } else if (added) {
      undoStatements = [env.DB.prepare('UPDATE added_parks SET data=? WHERE id=?').bind(JSON.stringify(before), entry.target)];
    } else {
      undoStatements = buildOverrideStatements(env, entry.target, before);
    }
  }

  const now = new Date().toISOString();
  // Atomic claim on the history row: concurrent rollbacks cannot both apply.
  const claim = env.DB.prepare('UPDATE history SET reverted = 1 WHERE seq = ? AND reverted = 0').bind(seq);
  const log = env.DB.prepare(
    "INSERT INTO history (ts, actor, kind, target, summary, ref_id, before_json, after_json) VALUES (?, ?, 'rollback', ?, ?, ?, ?, ?)"
  ).bind(now, actor, entry.target, 'تراجع عن: ' + (entry.summary || entry.kind), String(seq), isReview ? JSON.stringify({id:after.id}) : entry.after_json, entry.before_json);
  const results = await commit(env, rev, [claim, ...undoStatements, log,...(entry.kind==='submission-approve'?revokeRewards(env,entry.ref_id):[])]);
  if (results[0].meta.changes === 0) return { ok: false, error: 'already_reverted' };
  return { ok: true, target: entry.target };
}

// Owner-only rights request handling. Never expose a lookup by review ID publicly.
async function eraseReview(request,env,actor) {
  const b=await readJson(request); const id=b?.id;
  if (typeof id!=='string' || !/^sub-[0-9a-f-]{36}$/.test(id)) return bad('bad_reference');
  const rev=await revision(env);
  const rec=await env.DB.prepare("SELECT id,approved_target FROM submissions WHERE id=? AND type='review'").bind(id).first();
  if (!rec) return bad('not_found');
  const reviewId=rec.approved_target;
  await commit(env,rev,[
    ...revokeRewards(env,id),
    env.DB.prepare('DELETE FROM reviews WHERE id=?').bind(reviewId),
    env.DB.prepare('DELETE FROM submissions WHERE id=?').bind(id),
    env.DB.prepare("UPDATE history SET before_json=NULL,after_json=NULL,reverted=1 WHERE ref_id=? AND kind LIKE 'submission-%'").bind(id),
    env.DB.prepare("UPDATE history SET before_json=NULL,after_json=NULL WHERE kind='rollback' AND ref_id IN (SELECT CAST(seq AS TEXT) FROM history WHERE ref_id=? AND kind='submission-approve')").bind(id),
    env.DB.prepare("INSERT INTO history(ts,actor,kind,summary) VALUES (?,?,'review-erasure','حذف بيانات تقييم')").bind(new Date().toISOString(),actor),
  ]);
  return {ok:true};
}

/* ---------------- storage helpers ---------------- */

async function getOverride(env, parkId) {
  const rows = await env.DB.prepare('SELECT field, value FROM overrides WHERE park_id = ?').bind(parkId).all();
  const out = {};
  for (const r of rows.results) out[r.field] = JSON.parse(r.value);
  return out;
}

/** Replace a park's override set atomically: null fields = remove all overrides. */
function buildOverrideStatements(env, parkId, fields) {
  const stmts = [env.DB.prepare('DELETE FROM overrides WHERE park_id = ?').bind(parkId)];
  if (fields) {
    for (const [k, v] of Object.entries(fields)) {
      stmts.push(env.DB.prepare('INSERT INTO overrides (park_id, field, value) VALUES (?, ?, ?)').bind(parkId, k, JSON.stringify(v)));
    }
  }
  return stmts;
}

async function parkExists(env, baseIds, parkId) {
  if (baseIds.has(parkId)) return true;
  const row = await env.DB.prepare('SELECT 1 AS x FROM added_parks WHERE id = ?').bind(parkId).first();
  return !!row;
}

function baseIdSet() { return BASE_ID_SET; }
async function revision(env) { return (await env.DB.prepare('SELECT rev FROM admin_revision WHERE id=1').first()).rev; }
async function commit(env, expected, stmts) {
  const out = await env.DB.batch([
    env.DB.prepare('INSERT INTO transaction_guard(ok) SELECT CASE WHEN (SELECT rev FROM admin_revision WHERE id=1)=? THEN 1 ELSE 0 END').bind(expected),
    ...stmts,
    env.DB.prepare('UPDATE admin_revision SET rev=rev+1 WHERE id=1'),
    env.DB.prepare('DELETE FROM transaction_guard'),
  ]);
  return out.slice(1, -2);
}

async function rateLimit(env, request) {
  const h = await hashIp(request, env);
  const hourBucket = 'h:' + Math.floor(Date.now() / 3600e3);
  const dayBucket = 'd:' + Math.floor(Date.now() / 86400e3);
  // Atomic upsert-increment: safe under concurrent submissions from one IP.
  const results = await env.DB.batch([
    env.DB.prepare('INSERT INTO rate_limits (ip_hash, bucket, count, expires_at) VALUES (?, ?, 1, ?) ON CONFLICT (ip_hash, bucket) DO UPDATE SET count = MIN(count + 1, 6) RETURNING count').bind(h, hourBucket, (Math.floor(Date.now()/3600e3)+1)*3600e3),
    env.DB.prepare('INSERT INTO rate_limits (ip_hash, bucket, count, expires_at) VALUES (?, ?, 1, ?) ON CONFLICT (ip_hash, bucket) DO UPDATE SET count = MIN(count + 1, 21) RETURNING count').bind(h, dayBucket, (Math.floor(Date.now()/86400e3)+1)*86400e3),
  ]);
  const hourCount = results[0].results[0].count;
  const dayCount = results[1].results[0].count;
  if (hourCount > RL_HOUR) return { ok: false, retryAfterMinutes: 60 };
  if (dayCount > RL_DAY) return { ok: false, retryAfterMinutes: 1440 };
  return { ok: true };
}

/* ---------------- validation helpers ---------------- */

// A changed schedule is a new claim. Only an explicit owner review may carry
// fresh provenance for it; visitor corrections cannot supply those fields.
function clearStaleHoursEvidence(fields) {
  if(Object.hasOwn(fields,'hoursText')&&!Object.hasOwn(fields,'hoursTextEn'))fields.hoursTextEn='';
  if(['hours24','hoursText','hoursTextEn'].some(k=>Object.hasOwn(fields,k))&&
     (!Object.hasOwn(fields,'hoursSource')||!Object.hasOwn(fields,'hoursVerifiedOn'))) {
    fields.hoursSource='';fields.hoursVerifiedOn='';
  }
}
function validateField(key, value) {
  const englishLimits={nameEn:120,districtEn:80,descriptionEn:800,hoursTextEn:180,feeTextEn:80};
  if(key in englishLimits) return typeof value==='string'&&value.length<=englishLimits[key]?ok(cleanText(value,englishLimits[key])||''):bad('bad_english_text');
  switch (key) {
    case 'name': { const v = cleanText(value, 80); return v ? ok(v) : bad('bad_name'); }
    case 'district': { const v = cleanText(value, 60); return v ? ok(v) : bad('bad_district'); }
    case 'region': return REGIONS.includes(value) ? ok(value) : bad('bad_region');
    case 'lat': case 'lng': {
      const [min,max] = key === 'lat' ? [RIYADH_BBOX.latMin, RIYADH_BBOX.latMax] : [RIYADH_BBOX.lngMin, RIYADH_BBOX.lngMax];
      return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? ok(value) : bad('outside_riyadh');
    }
    case 'hours24': case 'isFree': case 'familyFriendly':
      return typeof value === 'boolean' ? ok(value) : bad('bad_bool');
    case 'hoursSource': return typeof value==='string'&&value.length<=180?ok(cleanText(value,180)||''):bad('bad_hours_source');
    case 'hoursVerifiedOn': return value===''||parkFacts.validHoursDate(value)?ok(value):bad('bad_hours_date');
    case 'hoursText': { const v = cleanText(value, 120); return ok(v || ''); }
    case 'feeText': { const v = cleanText(value, 60); return ok(v || ''); }
    case 'description': { const v = cleanText(value, 500); return ok(v || ''); }
    case 'features': {
      if (!Array.isArray(value)) return bad('bad_features');
      return ok(value.filter(f => FEATURE_KEYS.includes(f)));
    }
    case 'mapUrl': {
      if (value === '' || value === null || value === undefined) return ok('');
      if (typeof value !== 'string' || value.length > 300) return bad('bad_url');
      try {
        const u = new URL(value);
        const host = u.hostname.toLowerCase();
        const allowed = (['maps.google.com','www.google.com','google.com'].includes(host) && /^\/maps(?:\/|$)/.test(u.pathname)) || (host === 'maps.google.com' && u.pathname === '/' && u.searchParams.has('cid'));
        return (u.protocol === 'https:' && !u.port && !u.username && !u.password && allowed) ? ok(u.href) : bad('bad_url');
      } catch { return bad('bad_url'); }
    }
    case 'fenced': return (value === true || value === false || value === null) ? ok(value) : bad('bad_fenced');
    case 'shade': return (value === null || SHADES.includes(value)) ? ok(value) : bad('bad_shade');
    case 'surface': return (value === null || SURFACES.includes(value)) ? ok(value) : bad('bad_surface');
    default: return bad('field_not_editable');
  }
}

const ok = (value) => ({ ok: true, value });
const bad = (error) => ({ ok: false, error });

function publicParkLabel(value) {
  if(typeof value!=='string')return null;
  const s=value.normalize('NFKC').trim().replace(/ +/g,' ');
  return s.length>=2&&s.length<=70&&/^[\p{L}\p{M}\p{Nd} -]+$/u.test(s)&&/\p{L}/u.test(s)&&(s.match(/\p{Nd}/gu)||[]).length<6?s:null;
}

async function preserveParkNames(env,id,checked,current){
  const park=current??await visitPark(env,id);
  if(!park)return;
  const key=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
  const active=new Set([key(checked.name??park.name),key(checked.nameEn??park.nameEn)]);
  const aliases=[];
  for(const name of [...(park.searchAliases||[]),park.name,park.nameEn]){
    if(typeof name!=='string'||!key(name)||active.has(key(name)))continue;
    aliases.push(name);
    active.add(key(name));
  }
  checked.searchAliases=aliases;
}

function cleanText(v, max) {
  if (typeof v !== 'string') return null;
  return v.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max);
}
function cleanId(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{1,80}$/.test(s) ? s : null;
}
function slug(name) {
  const s = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'park';
}

/* ---------------- infra helpers ---------------- */

async function readJson(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return null;
  if (!request.body || Number(request.headers.get('Content-Length') || 0) > MAX_BODY) return null;
  try {
    const reader = request.body.getReader(); const decoder = new TextDecoder('utf-8',{fatal:true});
    let bytes = 0, text = '';
    for (;;) {
      const {value, done} = await reader.read(); if (done) break;
      if ((bytes += value.byteLength) > MAX_BODY) { await reader.cancel(); return null; }
      text += decoder.decode(value,{stream:true});
    }
    const parsed = JSON.parse(text + decoder.decode());
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}

function summarize(type, parkId, payloadJson) {
  if (type === 'correction') {
    try {if(Object.hasOwn(JSON.parse(payloadJson).fields||{},'name'))return 'اقتراح اسم الحديقة: '+parkId;}catch {}
    return 'تصحيح بيانات: '+parkId;
  }
  if (type === 'new_park') return 'اقتراح حديقة جديدة';
  try { return 'تقييم زائر (' + JSON.parse(payloadJson).rating + '/5): ' + parkId; } catch { return 'تقييم زائر: ' + parkId; }
}

async function verifyTurnstile(token, env) {
  if (!env.TURNSTILE_SECRET || !env.TURNSTILE_HOST || typeof token !== 'string' || !token || token.length>2048) return false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token}),signal:AbortSignal.timeout(4500)});
    if (!res.ok) return false;
    const v=await res.json();
    return v.success===true && v.hostname===env.TURNSTILE_HOST && v.action==='park_submission';
  } catch { return false; }
}

async function hashIp(request, env) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || !env.RATE_KEY || env.RATE_KEY.length < 32) throw new Error('rate limit unavailable');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(env.RATE_KEY), { name:'HMAC',hash:'SHA-256' },false,['sign']);
  const buf = await crypto.subtle.sign('HMAC',key,enc.encode(Math.floor(Date.now()/86400e3)+'|'+ip));
  return Array.from(new Uint8Array(buf), b=>b.toString(16).padStart(2,'0')).join('');
}

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.SITE_ORIGIN || 'https://moustafamagdi.github.io',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
}

function json(obj, status = 200, extra = {}, cache = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra, ...cache },
  });
}
