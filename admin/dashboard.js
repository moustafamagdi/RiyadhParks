
'use strict';
/* API base: same origin by default; override with ?api= for testing. */
const API = '';
const FIELD_LABELS = {
  name: 'الاسم', district: 'الحي', region: 'المنطقة', lat: 'خط العرض', lng: 'خط الطول',
  hours24: 'مفتوحة 24 ساعة', hoursText: 'المواعيد', hoursSource:'مصدر المواعيد العام', hoursVerifiedOn:'تاريخ التحقق من المواعيد', isFree: 'الدخول مجاني', feeText: 'الرسوم',
  familyFriendly: 'مناسبة للعائلات', features: 'المميزات', description: 'الوصف',
  mapUrl: 'رابط الخريطة', fenced: 'مسوّرة', shade: 'مظلة الألعاب', surface: 'أرضية الألعاب',
  nameEn:'الاسم بالإنجليزية',districtEn:'الحي بالإنجليزية',descriptionEn:'الوصف بالإنجليزية',hoursTextEn:'المواعيد بالإنجليزية',feeTextEn:'الرسوم بالإنجليزية'
};
const FEATURE_LABELS = { walking:'مضمار مشي', kids:'ألعاب أطفال', cycling:'مسار دراجات', sports:'ملاعب رياضية', water:'بحيرة / نوافير', restrooms:'دورات مياه', parking:'مواقف سيارات', food:'مقاهي / أكشاك', accessible:'ذوي الإعاقة', fenced:'مسوّرة (بسور)', rubber:'ألعاب ترتان/مطاطية' };
const SHADE_LABELS={"present": "توجد مظلة (التغطية غير محددة)", "full": "مظلة تغطي كل الألعاب", "partial": "مظلة تغطي بعض الألعاب", "none": "ألعاب بلا مظلة"};
const SURFACE_LABELS = { sand: 'رملية', rubber: 'ترتان/مطاطية' };
const EDITABLE = Object.keys(FIELD_LABELS);

let baseParks = [];
let baseById = new Map();
let overlay = { overrides: {}, addedParks: [], visitorReviews: {}, visitorRatings: {} };
let queue = [];
let visitGroups=new Map();
const VISIT_LABELS={shade:'هل توجد مظلة فوق ألعاب الأطفال؟',surface:'ما نوع أرضية الألعاب؟',restrooms:'هل توجد دورات مياه؟',fenced:'هل الحديقة مسوّرة؟',kids:'هل توجد منطقة ألعاب أطفال؟',walking:'هل يوجد ممشى؟',parking:'هل توجد مواقف سيارات للحديقة؟'};
const VISIT_ANSWERS={...SHADE_LABELS,rubber:'ترتان/مطاطية',sand:'رملية',yes:'نعم',no:'لا'};

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = String(text);
  return e;
}
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), 4000);
}
async function api(path, options = {}) {
  const res = await fetch(API + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || ('http_' + res.status));
    err.detail = data;
    throw err;
  }
  return data;
}
function fmtVal(k, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (k === 'features') return v.map(f => FEATURE_LABELS[f] || f).join('، ') || '—';
  if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
  if (k === 'shade') return SHADE_LABELS[v] || v;
  if (k === 'surface') return SURFACE_LABELS[v] || v;
  return String(v);
}
function effectivePark(id) {
  const added = overlay.addedParks.find(p => p.id === id);
  if (added) return { ...added };
  const base = baseById.get(id);
  if (!base) return null;
  return { ...base, ...(overlay.overrides[id] || {}) };
}

/* ---------- stats ---------- */
async function loadStats() {
  try {
    const s = await api('/api/admin/overview');
    const cards = [
      ['بانتظار المراجعة', s.pending, 'inbox', 'amber'],
      ['مقبولة', s.approved, 'check-circle', 'emerald'],
      ['مرفوضة', s.rejected, 'x-circle', 'slate'],
      ['حدائق معدّلة', s.editedParks, 'edit-3', 'blue'],
      ['حدائق مضافة', s.addedParks, 'map-pin', 'indigo'],
      ['تقييمات الزوار', s.visitorReviews, 'star', 'rose'],
    ];
    const row = document.getElementById('statsRow');
    row.textContent = '';
    for (const [label, val, icon, color] of cards) {
      const c = el('div', 'bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3');
      const ic = el('div', `w-9 h-9 rounded-lg bg-${color}-50 text-${color}-600 flex items-center justify-center shrink-0`);
      ic.innerHTML = `<i data-lucide="${icon}" class="w-4.5 h-4.5"></i>`;
      const tx = el('div');
      tx.appendChild(el('div', 'text-lg font-bold text-slate-900 leading-none', val));
      tx.appendChild(el('div', 'text-[11px] text-slate-500 mt-1', label));
      c.appendChild(ic); c.appendChild(tx);
      row.appendChild(c);
    }
    document.getElementById('queueBadge').textContent = s.pending || '';
    lucide.createIcons();
  } catch (e) {
    if (e.message === 'forbidden' || e.message === 'http_403') {
      document.getElementById('queueList').textContent = '';
      document.getElementById('queueList').appendChild(el('div', 'bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-4', 'الوصول مرفوض: هذه الصفحة متاحة لحساب المالك فقط عبر Cloudflare Access.'));
    } else {
      toast('تعذر تحميل الإحصائيات');
    }
  }
}

/* ---------- queue ---------- */
async function loadQueue() {
  const list = document.getElementById('queueList');
  list.textContent = '';
  let data;
  try {
    const [submissions,visits]=await Promise.all([api('/api/admin/submissions?status=pending'),api('/api/admin/visit-answers').catch(()=>({groups:[]}))]);data=submissions;renderVisitSummary(visits.groups);
  } catch { return; }
  queue = data.submissions;
  if (!queue.length) {
    list.appendChild(el('div', 'bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500', 'لا توجد مقترحات بانتظار المراجعة.'));
    return;
  }
  for (const sub of queue) list.appendChild(renderSubmission(sub));
  lucide.createIcons();
}


function visitProposalFields(park,visit){if(visit.question==='shade')return {shade:visit.answer};const feature=visit.question==='surface'?'rubber':visit.question,on=visit.question==='surface'?visit.answer==='rubber':visit.answer==='yes',fields={features:(park?.features||[]).filter(f=>f!==feature)};if(on)fields.features.push(feature);if(visit.question==='surface')fields.surface=visit.answer;if(visit.question==='fenced')fields.fenced=on;return fields;}
function renderVisitSummary(groups){
 visitGroups=new Map(groups.map(g=>[g.parkId+':'+g.question,g]));const box=document.getElementById('visitAnswersSummary');box.replaceChildren();if(!groups.length)return;
 box.append(el('h2','font-bold text-slate-900','إجابات زيارات الحدائق'),el('p','text-xs text-slate-600','آخر 90 يومًا، آخر إجابة لكل حساب وسؤال. تشمل الإجابات المعلقة والمعتمدة، وليست إثبات زيارة. لا تتغير البيانات دون موافقتك.'));
 for(const g of groups){const card=el('article','bg-white border border-slate-200 rounded-xl p-3 space-y-2'),park=effectivePark(g.parkId);card.append(el('h3','font-bold text-sm',park?.name||g.parkId),el('p','text-sm',VISIT_LABELS[g.question]));
 const current=el('p','text-xs text-slate-600');current.append(el('strong','','المسجل حاليًا: '),el('span','',VISIT_ANSWERS[g.current]||'غير مؤكد'));card.append(current);
 if(g.disputed)card.append(el('p','text-xs font-bold text-amber-800','توجد إجابات مختلفة تحتاج مراجعة'));
 for(const a of g.answers){const line=el('p','text-xs');line.append(el('strong','',VISIT_ANSWERS[a.answer]),' — '+a.count+' ',el('span','','إجابات'),': '+a.pending+' ',el('span','','بانتظار المراجعة'),' / '+a.approved+' ',el('span','','معتمدة'));card.append(line);}
 box.append(card);}
}

function renderSubmission(sub) {
  let approvedLocation, nameReview;
  const card = el('article', 'bg-white border border-slate-200 rounded-xl p-4 space-y-3');
  const head = el('div', 'flex flex-wrap items-center justify-between gap-2');
  const titleWrap = el('div', 'flex items-center gap-2 flex-wrap');
  const typeLabel = sub.visit?'إجابة زيارة':sub.type === 'correction' ? (sub.fields?.name?'اقتراح اسم الحديقة':'تصحيح بيانات') : sub.type === 'new_park' ? 'حديقة جديدة' : 'تقييم زائر';
  const typeColor = sub.type === 'correction' ? 'blue' : sub.type === 'new_park' ? 'indigo' : 'rose';
  titleWrap.appendChild(el('span', `text-[11px] font-bold px-2 py-0.5 rounded-full bg-${typeColor}-50 text-${typeColor}-700 border border-${typeColor}-200`, typeLabel));
  const park = sub.parkId ? effectivePark(sub.parkId) : null;
  titleWrap.appendChild(el('span', 'text-sm font-bold text-slate-900', sub.type === 'new_park' ? sub.park.name : (park ? park.name : sub.parkId)));
  head.appendChild(titleWrap);
  head.appendChild(el('span', 'text-[11px] text-slate-400', new Date(sub.submittedAt).toLocaleString('en-GB')));
  card.appendChild(head);

  if(sub.visit)card.appendChild(el('p','text-sm font-bold',VISIT_LABELS[sub.visit.question]+' '+(VISIT_ANSWERS[sub.visit.answer]||sub.visit.answer)));
  if (sub.type === 'correction') {
    const table = el('div', 'divide-y divide-slate-100 border border-slate-100 rounded-lg overflow-hidden');
    for (const [k, v] of Object.entries(sub.visit?visitProposalFields(park,sub.visit):sub.fields)) {
      const row = el('div', 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1.25fr)] sm:grid-cols-[110px_1fr_1fr] gap-2 px-3 py-2 text-xs items-start');
      row.appendChild(el('div', 'font-bold text-slate-600', FIELD_LABELS[k] || k));
      row.appendChild(el('div', 'diff-old rounded px-1.5 py-0.5 break-words min-w-0', fmtVal(k, park ? park[k] : null)));
      row.appendChild(el('div', 'diff-new rounded px-1.5 py-0.5 break-words min-w-0', fmtVal(k, v)));
      table.appendChild(row);
    }
    card.appendChild(table);
    if (sub.fields?.name && !sub.fields.nameEn) {
      const field = el('label','block text-sm font-bold','الاسم الإنجليزي عند الموافقة');
      const mode = el('select','block w-full rounded-lg border border-slate-200 p-2 text-sm');
      for (const [value,text] of [['','اختر ما سيحدث للاسم الإنجليزي'], ...(park?.nameEn?[['keep','الإبقاء على الاسم الحالي']]:[]), ['replace','اعتماد اسم إنجليزي مراجع']]) {
        const option=el('option','',text); option.value=value; mode.append(option);
      }
      field.append(mode);
      const current=el('p','text-xs text-slate-600');
      const currentLabel=el('bdi','',park?.nameEn||'لا يوجد اسم إنجليزي مسجل');currentLabel.dataset.originalContent='';
      current.append(el('span','','الاسم الإنجليزي الحالي:'),' ',currentLabel);
      const reviewField=el('label','text-sm','الاسم الإنجليزي المراجع');
      const input=el('input','block w-full rounded-lg border border-slate-200 p-2 text-sm');input.type='text';input.dir='ltr';input.maxLength=70;
      reviewField.append(input);reviewField.hidden=true;
      mode.addEventListener('change',()=>{reviewField.hidden=mode.value!=='replace';});
      nameReview=()=>{
        if(mode.value==='keep')return {mode:'keep'};
        if(mode.value==='replace'&&input.value.trim())return {mode:'replace',nameEn:input.value.trim()};
        if(mode.value==='replace')input.focus();else mode.focus();
        return null;
      };
      card.append(field,current,reviewField);
    }
  } else if (sub.type === 'new_park') {
    const grid = el('div', 'grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs');
    for (const [k, v] of Object.entries(sub.park)) {
      const cell = el('div', 'bg-slate-50 rounded-lg px-2.5 py-1.5');
      cell.appendChild(el('div', 'text-slate-400 text-[10px]', FIELD_LABELS[k] || k));
      cell.appendChild(el('div', 'font-semibold text-slate-700 break-words min-w-0', fmtVal(k, v)));
      grid.appendChild(cell);
    }
    card.appendChild(grid);
    card.appendChild(adminLocationPicker(sub.park, point => { approvedLocation = point; }));
  } else {
    const rev = el('div', 'bg-slate-50 rounded-lg px-3 py-2.5 space-y-1');
    const rhead = el('div', 'flex items-center gap-2 text-xs');
    rhead.appendChild(el('span', 'font-bold text-amber-600', '★'.repeat(sub.rating) + '☆'.repeat(5 - sub.rating)));
    rhead.appendChild(el('span', 'text-slate-500', 'بواسطة: ' + sub.author));
    rev.appendChild(rhead);
    const original=el('p', 'text-sm text-slate-700 leading-relaxed', sub.text);original.dataset.originalContent='';original.dir='auto';
    rev.append(el('span','block text-xs text-slate-500','تعليق الزائر (بلغته الأصلية)'),original);
    card.appendChild(rev);
  }

  const actions = el('div', 'flex flex-wrap gap-2 pt-1');
  const approveBtn = el('button', 'inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition');
  approveBtn.dataset.adminTone='primary';
  approveBtn.innerHTML = '<i data-lucide="check" class="w-3.5 h-3.5"></i><span>موافقة ونشر</span>';
  const shownVersion = overlay.version;
  approveBtn.addEventListener('click', () => {
    const review=nameReview?.();
    if(review===null){toast('اختر الإبقاء على الاسم الإنجليزي أو اكتب اسمًا مراجعًا.');return;}
    if(confirm('نشر هذه المشاركة الآن؟'))decide(sub.id,'approve',approveBtn,shownVersion,approvedLocation,review);
  });
  const rejectBtn = el('button', 'inline-flex items-center gap-1.5 bg-white hover:bg-red-50 text-red-600 border border-red-200 text-xs font-bold px-3.5 py-2 rounded-lg transition');
  rejectBtn.dataset.adminTone='danger';
  rejectBtn.innerHTML = '<i data-lucide="x" class="w-3.5 h-3.5"></i><span>رفض</span>';
  rejectBtn.addEventListener('click', () => decide(sub.id,'reject',rejectBtn,shownVersion));
  actions.appendChild(approveBtn);
  actions.appendChild(rejectBtn);
  card.appendChild(actions);
  return card;
}

async function decide(id, decision, btn, version, location, nameReview) {
  btn.disabled = true;
  try {
    await api(`/api/admin/submissions/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision, version, location, nameReview }) });
    toast(decision === 'approve' ? 'تمت الموافقة ونُشر التغيير في نموذج البيانات' : 'تم الرفض');
    await refreshAll();
  } catch (e) {
    btn.disabled = false;
    if (e.message==='visit_answer_superseded') toast('اعتُمدت إجابة أحدث لهذا السؤال في الحديقة نفسها. يمكنك رفض الإجابة الأقدم.');
    else if(e.message==='name_unchanged')toast('الاسم المقترح مطابق للاسم الحالي. يمكنك رفض الاقتراح دون تعديل البيانات.');
    else if(e.message==='name_review_required')toast('راجع الاسم الإنجليزي قبل اعتماد التغيير.');
    else if(e.message==='bad_name_review')toast('راجع اختيار الاسم الإنجليزي أو صحّح الاسم المكتوب.');
    else toast(e.message==='stale_change' ? 'تغيّرت البيانات. راجع القائمة المحدّثة قبل اتخاذ القرار.' : 'لم يُحفَظ القرار. حاول مرة أخرى.');
    if (e.message==='stale_change') await refreshAll();
  }
}

/* ---------- park editor ---------- */
function setupEditor() {
  const input = document.getElementById('parkSearch');
  const results = document.getElementById('parkResults');
  function renderResults() {
    const q = input.value.trim();
    results.textContent = '';
    if (q.length < 2) return;
    const matches = [...baseParks.map(p=>effectivePark(p.id)),...overlay.addedParks].filter(p => [p.name,p.nameEn,p.district,p.districtEn,...(p.searchAliases||[]),window.RPUI?.english(p.name),window.RPUI?.english(p.district)].some(v=>String(v||'').toLowerCase().includes(q.toLowerCase()))).slice(0, 20);
    for (const p of matches) {
      const btn = el('button', 'w-full text-right px-2 py-2 hover:bg-emerald-50 rounded-lg flex items-center justify-between gap-2');
      const tx = el('div');
      const nameNode=el('div', 'text-sm font-bold text-slate-800', p.name);window.RPUI?.bind(nameNode,()=>window.RPUI.parkValue(p,'name'));tx.appendChild(nameNode);
      tx.appendChild(el('div', 'text-[11px] text-slate-500', (p.district || '') + ' • ' + (p.region || '')));
      btn.appendChild(tx);
      if (overlay.overrides[p.id]) btn.appendChild(el('span', 'text-[10px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded-full', 'معدّلة'));
      btn.addEventListener('click', () => openEditor(p.id));
      results.appendChild(btn);
    }
    if (!matches.length) results.appendChild(el('div', 'text-xs text-slate-400 px-2 py-3', 'لا نتائج'));
  }
  input.addEventListener('input', renderResults);
}

function openEditor(id) {
  const panel = document.getElementById('editorPanel');
  panel.classList.remove('hidden');
  panel.textContent = '';
  const eff = effectivePark(id);
  const base = eff;
  const version = overlay.version;
  if (!base) { panel.appendChild(el('p', 'text-sm text-red-600', 'حديقة غير معروفة')); return; }

  const editorTitle=el('h3', 'text-sm font-bold text-slate-900', 'تعديل: ' + base.name);window.RPUI?.bind(editorTitle,()=>window.RPUI.t('تعديل: ')+window.RPUI.parkValue(base,'name'));panel.appendChild(editorTitle);
  panel.appendChild(el('p','text-xs text-slate-600','معرّف الحديقة: '+id));
  const edited = {};
  const form = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');
  form.append(el('h4','sm:col-span-2 font-bold text-slate-900','المحتوى الأصلي (العربية)'));

  function textField(k, type = 'text') {
    const wrap = el('label', 'block');
    wrap.appendChild(el('span', 'block text-[11px] font-bold text-slate-500 mb-1', FIELD_LABELS[k]));
    const inp = el('input', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500');
    inp.type = type; if (type==='number') inp.step='any';
    if(type==='text')inp.dir='auto';
    inp.value = eff[k] === null || eff[k] === undefined ? '' : eff[k];
    inp.addEventListener('input', () => {
      let v = inp.value;
      if (type === 'number') v = inp.value === '' ? null : Number(v);
      if (v !== base[k]) edited[k] = v; else delete edited[k];
    });
    wrap.appendChild(inp);
    return wrap;
  }
  function boolField(k) {
    const wrap = el('label', 'block');
    wrap.appendChild(el('span', 'block text-[11px] font-bold text-slate-500 mb-1', FIELD_LABELS[k]));
    const sel = el('select', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
    for (const [val, label] of [...(typeof eff[k]!=='boolean'?[[null,'غير مؤكد']]:[]),[true, 'نعم'], [false, 'لا']]) {
      const o = el('option', '', label); o.value = String(val);
      if ((eff[k] ?? null) === val) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      const v = sel.value === 'null' ? null : sel.value === 'true';
      if (v !== base[k]) edited[k] = v; else delete edited[k];
    });
    wrap.appendChild(sel);
    return wrap;
  }
  function triField(k, labels) {
    const wrap = el('label', 'block');
    wrap.appendChild(el('span', 'block text-[11px] font-bold text-slate-500 mb-1', FIELD_LABELS[k]));
    const sel = el('select', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
    const opts = [[null, 'غير مؤكد'], [true, labels[0]], [false, labels[1]]];
    for (const [val, label] of opts) {
      const o = el('option', '', label); o.value = String(val);
      if ((eff[k] ?? null) === val) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      const v = sel.value === 'null' ? null : sel.value === 'true';
      if (v !== base[k]) edited[k] = v; else delete edited[k];
    });
    wrap.appendChild(sel);
    return wrap;
  }
  function regionField() {
    const wrap = el('label', 'block');
    wrap.appendChild(el('span', 'block text-[11px] font-bold text-slate-500 mb-1', FIELD_LABELS.region));
    const sel = el('select', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
    for (const r of ['وسط الرياض', 'شمال الرياض', 'جنوب الرياض', 'شرق الرياض', 'غرب الرياض']) {
      const o = el('option', '', r); o.value = r;
      if (eff.region === r) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => { if (sel.value !== base.region) edited.region = sel.value; else delete edited.region; });
    wrap.appendChild(sel);
    return wrap;
  }

  form.appendChild(textField('name'));
  form.appendChild(textField('district'));
  form.appendChild(regionField());
  form.appendChild(adminLocationPicker(eff, point => {
    for (const key of ['lat','lng']) { if (point[key] !== base[key]) edited[key] = point[key]; else delete edited[key]; }
  }));
  form.appendChild(boolField('hours24'));
  form.appendChild(textField('hoursText'));
  form.appendChild(textField('hoursSource'));
  form.appendChild(textField('hoursVerifiedOn','date'));
  form.appendChild(el('p','sm:col-span-2 text-xs text-slate-600','لإدراج الحديقة في فلتر 24 ساعة، سجل 24/7 في المواعيد ومصدرًا عامًا وتاريخ تحقق؛ لا تدخل معلومات شخصية.'));
  form.appendChild(boolField('isFree'));
  form.appendChild(textField('feeText'));
  form.appendChild(boolField('familyFriendly'));
  form.appendChild(triField('fenced', ['مسوّرة', 'غير مسوّرة']));
  form.appendChild(textField('mapUrl'));
  const surface=el('select','w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
  for (const [v,label] of [['','غير مؤكدة'],...Object.entries(SURFACE_LABELS)]) {
    const item=el('option','',label); item.value=v; surface.appendChild(item);
  }
  surface.value=eff.surface || '';
  surface.addEventListener('change',()=>{const v=surface.value||null; if(v!==(eff.surface??null)) edited.surface=v; else delete edited.surface;});
  const surfaceLabel=el('label','block'); surfaceLabel.append(el('span','block text-[11px] font-bold text-slate-500 mb-1',FIELD_LABELS.surface),surface);
  form.appendChild(surfaceLabel);
  const shade=el('select','w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
  for (const [v,label] of [['','غير مؤكدة'],...Object.entries(SHADE_LABELS)]) {
    const item=el('option','',label); item.value=v; shade.appendChild(item);
  }
  shade.value=eff.shade || '';
  shade.addEventListener('change',()=>{const v=shade.value||null; if(v!==(eff.shade??null)) edited.shade=v; else delete edited.shade;});
  const shadeLabel=el('label','block'); shadeLabel.append(el('span','block text-[11px] font-bold text-slate-500 mb-1',FIELD_LABELS.shade),shade);
  form.appendChild(shadeLabel);

  const featWrap = el('div', 'sm:col-span-2');
  featWrap.appendChild(el('span', 'block text-[11px] font-bold text-slate-500 mb-1.5', FIELD_LABELS.features));
  const featRow = el('div', 'flex flex-wrap gap-1.5');
  const featSet = new Set(eff.features || []);
  for (const [key, label] of Object.entries(FEATURE_LABELS)) {
    const b = el('button', 'text-[11px] px-2.5 py-1 rounded-lg border transition ' + (featSet.has(key) ? 'bg-emerald-600 text-white border-emerald-600 font-bold' : 'bg-white text-slate-600 border-slate-300'), label);
    b.type = 'button';
    b.addEventListener('click', () => {
      featSet.has(key) ? featSet.delete(key) : featSet.add(key);
      b.className = 'text-[11px] px-2.5 py-1 rounded-lg border transition ' + (featSet.has(key) ? 'bg-emerald-600 text-white border-emerald-600 font-bold' : 'bg-white text-slate-600 border-slate-300');
      const cur = [...featSet].sort();
      const baseCur = [...(base.features || [])].sort();
      if (JSON.stringify(cur) !== JSON.stringify(baseCur)) edited.features = cur; else delete edited.features;
    });
    featRow.appendChild(b);
  }
  featWrap.appendChild(featRow);
  form.appendChild(featWrap);

  const descWrap = el('label', 'block sm:col-span-2');
  descWrap.appendChild(el('span', 'block text-[11px] font-bold text-slate-500 mb-1', FIELD_LABELS.description));
  const desc = el('textarea', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm h-20 focus:outline-none focus:ring-2 focus:ring-emerald-500');
  desc.dir='auto';
  desc.value = eff.description || '';
  desc.addEventListener('input', () => { if (desc.value !== (base.description || '')) edited.description = desc.value; else delete edited.description; });
  descWrap.appendChild(desc);
  form.appendChild(descWrap);
  const english=el('div','sm:col-span-2 grid gap-3');
  english.append(el('h4','font-bold text-slate-900','إدارة المحتوى الإنجليزي'),el('p','text-xs text-slate-500','اتركه فارغًا لاستخدام ترجمة الدليل إن وجدت. النصوص الأصلية لا تتغير عند تبديل اللغة.'));
  for(const key of ['nameEn','districtEn','descriptionEn','hoursTextEn','feeTextEn']){
    const item=textField(key);let input=item.querySelector('input');
    if(key==='descriptionEn'){
      const area=el('textarea',input.className+' h-24');area.value=input.value;input.replaceWith(area);input=area;
      input.addEventListener('input',()=>{if(input.value!==(base[key]||''))edited[key]=input.value;else delete edited[key];});
    }
    input.dir='ltr';input.maxLength={nameEn:120,districtEn:80,descriptionEn:800,hoursTextEn:180,feeTextEn:80}[key];
    input.placeholder=window.RPUI?.english(eff[key.slice(0,-2)])||'';
    english.append(item);
  }
  form.append(english);

  panel.appendChild(form);

  const actions = el('div', 'flex items-center gap-2 pt-1');
  const saveBtn = el('button', 'inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition');
  saveBtn.dataset.adminTone='primary';
  saveBtn.innerHTML = '<i data-lucide="save" class="w-3.5 h-3.5"></i><span>حفظ التعديلات</span>';
  saveBtn.addEventListener('click', async () => {
    if (!Object.keys(edited).length) { toast('لا تغييرات للحفظ'); return; }
    saveBtn.disabled = true;
    try {
      await api('/api/admin/parks/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify({ fields: edited, version }) });
      toast('تم الحفظ — ظهر التغيير في نموذج البيانات');
      await refreshAll();
      openEditor(id);
    } catch (e) {
      toast(e.message==='stale_change' ? 'تغيّرت البيانات. أعد فتح الحديقة لمراجعة النسخة الحالية؛ لم تُحفَظ تعديلاتك.' : 'لم تُحفَظ التعديلات. راجع الحقول.');
    } finally {
      saveBtn.disabled = false;
    }
  });
  actions.appendChild(saveBtn);
  const hint = el('span', 'text-[11px] text-slate-400', 'تُحفظ التعديلات فوق بيانات الموقع الأساسية ويمكن التراجع عنها من تبويب السجل.');
  actions.appendChild(hint);
  panel.appendChild(actions);

  const hasOverride = !!overlay.overrides[id];
  if (hasOverride) {
    const note = el('div', 'bg-blue-50 border border-blue-200 text-blue-700 text-[11px] rounded-lg px-3 py-2', 'هذه الحديقة لديها تعديلات محفوظة فوق البيانات الأساسية. القيم الظاهرة هي القيم الفعلية الحالية.');
    panel.appendChild(note);
  }
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  lucide.createIcons();
}

/* ---------- history ---------- */
async function loadHistory() {
  const list = document.getElementById('historyList');
  list.textContent = '';
  let data;
  try { data = await api('/api/admin/history?limit=50'); } catch { return; }
  if (!data.entries.length) {
    list.appendChild(el('div', 'bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500', 'لا يوجد سجل بعد.'));
    return;
  }
  const KIND_LABELS = {
    'submission-approve': 'موافقة على مقترح', 'submission-reject': 'رفض مقترح',
    'park-edit': 'تعديل مباشر', 'park-add': 'إضافة حديقة', 'rollback': 'تراجع', 'redact': 'تنقيح السجل'
  };
  for (const e of data.entries) {
    const row = el('div', 'bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2');
    const tx = el('div', 'min-w-0');
    const top = el('div', 'flex items-center gap-2 flex-wrap');
    top.appendChild(el('span', 'text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full', '#' + e.seq));
    top.appendChild(el('span', 'text-[11px] font-bold text-emerald-700', KIND_LABELS[e.kind] || e.kind));
    top.appendChild(el('span', 'text-xs text-slate-700', e.summary || ''));
    if (e.reverted) top.appendChild(el('span', 'text-[10px] font-bold bg-red-50 text-red-600 px-1.5 py-0.5 rounded-full', 'تم التراجع عنه'));
    tx.appendChild(top);
    tx.appendChild(el('div', 'text-[10px] text-slate-400 mt-0.5', new Date(e.ts).toLocaleString('en-GB') + ' • ' + (e.actor || '')));
    const snapshot=el('details','w-full text-xs'); snapshot.appendChild(el('summary','font-bold text-slate-600','تفاصيل التغيير'));
    for (const [label,data] of [['قبل',e.before],['بعد',e.after]]) {
      const section=el('div','mt-2'); section.appendChild(el('strong','',label));
      for (const [k,v] of Object.entries(data||{})) section.appendChild(el('p','break-words',`${FIELD_LABELS[k]||k}: ${fmtVal(k,v)}`));
      snapshot.appendChild(section);
    }
    row.append(tx,snapshot);
    if (['park-edit', 'park-add', 'submission-approve'].includes(e.kind) && !e.reverted && ![e.before,e.after].some(x=>JSON.stringify(x)?.includes('‹محذوف›'))) {
      const rb = el('button', 'inline-flex items-center gap-1 text-[11px] font-bold text-red-600 border border-red-200 hover:bg-red-50 px-2.5 py-1.5 rounded-lg transition shrink-0');
      rb.dataset.adminTone='warning';
      rb.innerHTML = '<i data-lucide="undo-2" class="w-3 h-3"></i><span>تراجع</span>';
      rb.addEventListener('click', async () => {
        if (!confirm('التراجع عن هذا التغيير المنشور؟')) return;
        rb.disabled = true;
        try {
          await api('/api/admin/rollback', { method: 'POST', body: JSON.stringify({ seq: e.seq }) });
          toast('تم التراجع عن التغيير');
          await refreshAll();
          await loadHistory();
        } catch (err) {
          rb.disabled = false;
          toast(err.message==='rollback_conflict' ? 'هذا التغيير تبعته تعديلات أحدث. تراجع عنها أولًا.' : err.message==='rollback_has_reviews' ? 'أزل تقييمات الحديقة المنشورة قبل التراجع عن إضافتها.' : 'لم يتم التراجع. حدّث السجل وحاول مرة أخرى.');
        }
      });
      row.appendChild(rb);
    }
    list.appendChild(row);
  }
  lucide.createIcons();
}

/* ---------- owner tools ---------- */
function addExtraOwnerTools() {
  const box=(title,parent)=>{const d=el('details','bg-white rounded-xl border p-4 mb-3');d.append(el('summary','font-bold',title));const f=el('form','grid gap-2 mt-3');d.append(f);parent.prepend(d);return f;};
  const input=(form,label,type='text')=>{const wrap=el('label','grid gap-1 text-sm');const v=el('input','border rounded p-2');v.type=type;v.required=true;if(type==='number')v.step='any';wrap.append(el('span','',label),v);form.append(wrap);return v;};
  const button=(form,label)=>{const b=el('button','bg-emerald-700 text-white rounded p-2',label);b.type='submit';form.append(b);return b;};
  const create=box('إضافة حديقة مباشرةً',document.getElementById('tab-editor'));
  create.append(el('p','text-xs','إضافة المالك تظهر في دليل النسخة الحالية مباشرة، دون قائمة انتظار.'));
  const name=input(create,'اسم الحديقة الجديدة'),district=input(create,'حي الحديقة الجديدة');
  const region=el('select','border rounded p-2');region.setAttribute('aria-label','منطقة الحديقة الجديدة');
  for(const r of ['وسط الرياض','شمال الرياض','جنوب الرياض','شرق الرياض','غرب الرياض'])region.append(new Option(r,r));create.append(region);
  const lat=input(create,'عرض الحديقة الجديدة','number'),lng=input(create,'طول الحديقة الجديدة','number');
  const save=button(create,'إضافة الحديقة مباشرةً');save.dataset.adminTone='primary';save.dataset.adminAction='add';
  create.onsubmit=async e=>{e.preventDefault();if(!confirm('إضافة هذه الحديقة مباشرة؟'))return;save.disabled=true;try{await api('/api/admin/parks',{method:'POST',body:JSON.stringify({park:{name:name.value,district:district.value,region:region.value,lat:Number(lat.value),lng:Number(lng.value)}})});create.reset();toast('تمت إضافة الحديقة مباشرة');await refreshAll();}catch{toast('تعذرت الإضافة. راجع اسم الحديقة والإحداثيات.');}finally{save.disabled=false;}};
  const redact=box('طلبات الخصوصية: تنقيح سجل حديقة',document.getElementById('tab-history'));
  redact.append(el('p','text-xs','صحّح النص المنشور أولًا في تبويب تعديل الحدائق. التنقيح يزيل النص المطابق من السجل النشط لهذه الحديقة، وليس من نسخ الاستعادة فورًا.'));
  const id=input(redact,'معرّف الحديقة للتنقيح');id.dir='ltr';
  const field=el('select','border rounded p-2');field.setAttribute('aria-label','الحقل الذي صُحّح');
  for(const k of ['name','district','hoursText','hoursSource','feeText','description','mapUrl'])field.append(new Option(FIELD_LABELS[k],k));redact.append(field);
  const value=input(redact,'النص المطابق المراد تنقيحه');value.maxLength=200;
  const apply=button(redact,'تنقيح السجل النشط');apply.dataset.adminTone='danger';apply.dataset.adminAction='redact';
  redact.onsubmit=async e=>{e.preventDefault();if(!confirm('تنقيح النص المطابق من السجل النشط؟'))return;apply.disabled=true;try{const r=await api('/api/admin/parks/'+encodeURIComponent(id.value.trim())+'/redact',{method:'POST',body:JSON.stringify({field:field.value,value:value.value})});redact.reset();toast('السجلات المنقّحة: '+r.redactedRows);await loadHistory();}catch(err){toast(err.message==='still_present'?'صحّح النص الموجود في الحديقة أولًا.':'تعذر التنقيح. راجع المعرّف والنص.');}finally{apply.disabled=false;}};
}

/* ---------- tabs & boot ---------- */
let analyticsRequest=0;
async function loadAnalytics() {
  const ticket=++analyticsRequest,content=document.getElementById('analyticsContent');
  content.textContent='جاري تحميل الإحصائيات…';
  try {
    const data=await api('/api/admin/analytics?days='+document.getElementById('analyticsDays').value);
    if(ticket!==analyticsRequest)return;
    content.textContent='';
    const totals=el('div','grid grid-cols-2 gap-3');
    for(const [label,value] of [['فتح الحدائق',data.totals.opens],['ضغطات الاتجاهات',data.totals.directions]]){
      const card=el('div','bg-white border border-slate-200 rounded-xl p-4');
      card.append(el('p','text-sm text-slate-500',label),el('strong','text-2xl text-slate-900',Number(value).toLocaleString('en-US')));totals.append(card);
    }
    content.append(totals,el('p','text-xs text-slate-500',data.from+' → '+data.through));
    if(!data.parks.length){content.append(el('p','bg-white border rounded-xl p-4','لا توجد أحداث مسجلة في هذه الفترة بعد.'));return;}
    const columns=el('div','grid sm:grid-cols-2 gap-3');
    for(const [heading,key] of [['أكثر الحدائق فتحًا','opens'],['أكثر الحدائق طلبًا للاتجاهات','directions']]){
      const section=el('section','bg-white border border-slate-200 rounded-xl p-4');section.append(el('h3','font-bold text-slate-900 mb-3',heading));
      const table=el('table','rp-analytics-table');table.setAttribute('aria-label',heading);
      const header=el('tr');header.append(el('th','','الحديقة'),el('th','','العدد'));const head=el('thead');head.append(header);table.append(head);
      const body=el('tbody');
      for(const row of [...data.parks].filter(p=>p[key]>0).sort((a,b)=>b[key]-a[key]||a.parkId.localeCompare(b.parkId)).slice(0,10)){
        const tr=el('tr'),name=el('td');const park=effectivePark(row.parkId);
        const button=el('button','text-emerald-700 underline text-right',park?.name||row.parkId);button.type='button';
        if(park)window.RPUI?.bind(button,()=>window.RPUI.parkValue(park,'name'));
        button.onclick=()=>{if(park){selectTab('editor');openEditor(row.parkId);}};
        name.append(button);tr.append(name,el('td','',Number(row[key]).toLocaleString('en-US')));body.append(tr);
      }
      table.append(body);section.append(table);columns.append(section);
    }
    content.append(columns);
    const section=el('section','bg-white border border-slate-200 rounded-xl p-4');section.append(el('h3','font-bold text-slate-900 mb-3','التوزيع اليومي'));
    const table=el('table','rp-analytics-table'),head=el('thead'),header=el('tr');
    for(const label of ['التاريخ','فتح الحدائق','ضغطات الاتجاهات'])header.append(el('th','',label));head.append(header);table.append(head);
    const body=el('tbody');for(const row of [...data.daily].reverse()){const tr=el('tr');tr.append(el('td','',row.day),el('td','',row.opens),el('td','',row.directions));body.append(tr);}table.append(body);section.append(table);content.append(section);
  } catch {if(ticket===analyticsRequest)content.textContent='تعذر تحميل الإحصائيات. حاول مرة أخرى.';}
}
function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('bg-emerald-600', 'text-white'));
      btn.classList.add('bg-emerald-600', 'text-white');
      for (const t of ['queue', 'editor', 'history','analytics']) {
        document.getElementById('tab-' + t).classList.toggle('hidden', t !== btn.dataset.tab);
      }
      if (btn.dataset.tab === 'history') loadHistory();
      if (btn.dataset.tab === 'analytics') loadAnalytics();
    });
  });
  document.querySelector('.tab-btn[data-tab="queue"]').classList.add('bg-emerald-600', 'text-white');
}

async function refreshAll() {
  try { overlay = await api('/api/public/overlay'); } catch {
    document.getElementById('queueList').textContent = 'تعذر تحميل البيانات الحالية. أعد تحميل الصفحة قبل إجراء أي تعديل.';
    return;
  }
  document.getElementById('parkSearch')?.dispatchEvent(new Event('input'));
  await loadStats();
  window.RPUI?.registerParks([...baseParks.map(p=>effectivePark(p.id)),...overlay.addedParks]);
  if (window.communityEnabled) await loadQueue();
}

function selectTab(name) {
  if (!['queue','editor','history','analytics'].includes(name)) return;
  document.querySelector(`.tab-btn[data-tab="${name}"]`)?.click();
}

(async function boot() {
  let caps;
  try { caps=await api('/api/admin/capabilities'); } catch { document.getElementById('queueList').textContent='تعذر التحقق من إعدادات اللوحة.'; return; }
  setupTabs();
  if (!caps.community) { document.querySelector('[data-tab=queue]').hidden=true; document.getElementById('tab-queue').classList.add('hidden'); selectTab('editor'); }
  window.communityEnabled=caps.community;
  if(caps.community){
    const portal=el('details','bg-white rounded-xl border p-4');
    portal.append(el('summary','font-bold','طلبات الخصوصية: حذف تقييم'));
    const note=el('p','text-xs my-2','استخدم مرجع المشاركة بعد التحقق من حق مقدم الطلب. الحذف من النظام النشط، ولا يمحو نسخ الاستعادة فورًا.');
    const ref=el('input','border rounded p-2 text-sm');ref.setAttribute('aria-label','مرجع المشاركة');ref.dir='ltr';
    const erase=el('button','border rounded p-2 text-sm','حذف التقييم');
    erase.dataset.adminTone='danger';erase.dataset.adminAction='delete';
    erase.onclick=async()=>{const id=ref.value.trim();if(!id||!confirm('حذف التقييم من النظام النشط؟'))return;erase.disabled=true;try{await api('/api/admin/reviews/erase',{method:'POST',body:JSON.stringify({id})});ref.value='';toast('تم الحذف من النظام النشط');await refreshAll();} catch{toast('تعذر الحذف. راجع المرجع.');} finally{erase.disabled=false;}};
    portal.append(note,ref,erase);document.getElementById('tab-history').prepend(portal);
  }
  if (caps.community) addExtraOwnerTools();
  try {
    let loaded = false;
    for (const candidate of ['/admin/parks-base.json']) {
      try {
        const res = await fetch(candidate);
        if (!res.ok) continue;
        baseParks = await res.json();
        loaded = true;
        break;
      } catch { /* try next */ }
    }
    if (!loaded) throw new Error('not found');
    baseById = new Map(baseParks.map(p => [p.id, p]));
  } catch {
    toast('تعذر تحميل بيانات الحدائق الأساسية');
  }
  setupEditor();
  document.getElementById('analyticsDays').addEventListener('change',loadAnalytics);
  document.getElementById('refreshAnalytics').addEventListener('click',loadAnalytics);
  await refreshAll();
  const params = new URLSearchParams(location.search);
  if (params.get('tab')) selectTab(params.get('tab'));
  if (params.get('park')) { selectTab('editor'); openEditor(params.get('park')); }
  lucide.createIcons();
})();
