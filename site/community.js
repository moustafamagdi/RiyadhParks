/**
 * RiyadhParks community module (private test stage).
 * Adds: moderated visitor submissions (corrections / new parks / reviews)
 * and applies the approved overlay (admin edits, added parks, visitor reviews)
 * on top of the embedded base data. Degrades silently when the API is down.
 *
 * Loaded AFTER the main inline script; uses its globals: state, renderAll,
 * FEATURE_DEFS, showToast.
 */
(function () {
  'use strict';
  const API = (window.RP_API_BASE || '').replace(/\/+$/, '');
  const TURNSTILE = window.RP_SITE_KEY || '';
  let widget = null, challenge = '', widgetLoader, nameCorrectionsEnabled=false;
  const REGIONS = ['وسط الرياض', 'شمال الرياض', 'جنوب الرياض', 'شرق الرياض', 'غرب الرياض'];
  const FEATURE_KEYS = (typeof FEATURE_DEFS !== 'undefined' ? FEATURE_DEFS : []).map(f => f.key);
  const FEATURE_LABELS = Object.fromEntries((typeof FEATURE_DEFS !== 'undefined' ? FEATURE_DEFS : []).map(f => [f.key, f.label]));

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function notify(msg) {
    if (typeof showToast === 'function') showToast(msg);
  }

  /* ---------------- overlay ---------------- */
  async function applyOverlay() {
    if (typeof state === 'undefined') return;
    let ov;
    try {
      const res = await fetch(API + '/api/public/overlay');
      ov = await res.json();
      if (!ov.ok) return;
      nameCorrectionsEnabled=ov.nameCorrectionsEnabled===true;
    } catch { return; } // API unavailable: site keeps working on embedded data

    for (const p of state.parks) {
      const delta = ov.overrides[p.id];
      if (delta) { window.RPFacilityFacts.applyParkOverlay(p,delta); if ('district' in delta) p.districtKey=delta.district; }
    }
    for(const p of state.parks) p.visitorRating=ov.visitorRatings?.[p.id]||null;
    for (const np of ov.addedParks || []) {
      if (state.parks.some(p => p.id === np.id)) continue;
      state.parks.push({
        rating: null, reviews: null, hours24: false, isFree: null, familyFriendly: null, feeText:'رسوم الدخول غير مؤكدة', hoursText:'المواعيد غير مؤكدة',
        features: [], description: '', mapUrl: '', area: null, nameEn: '', fenced: null, surface: null,
        ...np,visitorRating:ov.visitorRatings?.[np.id]||null,
      });
    }
    window.RPUI?.registerParks(state.parks);
    if (typeof renderAll === 'function') { populateDistrictSelect(); renderAll(); }
    window.rpOpenLinkedPark?.();
    const linked=new URLSearchParams(location.search),intent=linked.get('action'),id=linked.get('park');
    if(['review','correction'].includes(intent)&&state.parks.some(p=>p.id===id))openModal(intent,id);
  }

  /* ---------------- modal ---------------- */
  let modal, tabsBar, bodyEl, currentParkId = null;

  function buildModal() {
    modal = el('div', 'hidden fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-0 sm:p-4');
    const backdrop = el('div', 'absolute inset-0 bg-slate-900/50');
    backdrop.addEventListener('click', closeModal);
    const panel = el('div', 'rp-community-panel relative bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92svh] overflow-y-auto');

    const head = el('div', 'sticky top-0 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between z-10');
    const title = el('h2', 'text-sm font-bold text-slate-900', 'شارك معلومة مع دليل حدائق الرياض');
    const closeBtn = el('button', 'text-slate-400 hover:text-slate-600 p-1');
    closeBtn.innerHTML = '<i data-lucide="x" class="w-5 h-5"></i>';
    closeBtn.addEventListener('click', closeModal);
    head.appendChild(title); head.appendChild(closeBtn);

    tabsBar = el('div', 'flex gap-1 px-4 pt-3');
    const tabs = [
      ['correction', 'تصحيح معلومة'],
      ['new_park', 'إضافة حديقة'],
      ['review', 'تقييم حديقة'],
    ];
    for (const [key, label] of tabs) {
      const b = el('button', 'rp-tab text-xs font-bold px-3 py-1.5 rounded-lg border transition', label);
      b.dataset.tab = key;
      b.type = 'button';
      b.addEventListener('click', () => showTab(key));
      tabsBar.appendChild(b);
    }

    bodyEl = el('div', 'px-4 py-4');
    panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true'); panel.setAttribute('aria-label',title.textContent);
    closeBtn.setAttribute('aria-label','إغلاق'); closeBtn.id='rpClose';
    panel.appendChild(head);
    panel.appendChild(tabsBar);
    panel.appendChild(bodyEl);
    modal.appendChild(backdrop);
    modal.appendChild(panel);
    document.body.appendChild(modal);
  }

  function clearChallenge() { if (widget !== null) window.turnstile?.remove(widget); widget = null; challenge = ''; }
  let lastFocus,activeTab;const tabDrafts=new Map();
  let disposeLocationPicker = () => {};
  function showTab(key) {
    const previous=bodyEl.querySelector('form');if(previous&&activeTab){if(!previous.hidden)tabDrafts.set(activeTab,previous);else tabDrafts.delete(activeTab);}activeTab=key;
    disposeLocationPicker();
    clearChallenge();
    tabsBar.querySelectorAll('.rp-tab').forEach(b => {
      const on = b.dataset.tab === key;
      b.className = 'rp-tab text-xs font-bold px-3 py-1.5 rounded-lg border transition ' +
        (on ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300');
    });
    bodyEl.textContent = '';
    if(tabDrafts.has(key))bodyEl.appendChild(tabDrafts.get(key));
    else if (key === 'correction') bodyEl.appendChild(correctionForm());
    else if (key==='new_park') bodyEl.appendChild(newParkForm());
    else bodyEl.appendChild(reviewForm());
    bodyEl.querySelector('form')?._mountLocationPicker?.();
    if (window.lucide) lucide.createIcons();
    mountChallenge();
  }

  function openModal(tab, parkId) {
    tabDrafts.clear();activeTab=null;lastFocus = document.activeElement;
    currentParkId = parkId || null;
    modal.classList.remove('hidden');
    for (const child of document.body.children) if (child !== modal && !['SCRIPT','STYLE','DIALOG'].includes(child.tagName)) child.inert=true;
    document.body.style.overflow = 'hidden';
    showTab(tab || (parkId ? 'correction' : 'new_park'));
    document.getElementById('rpClose').focus();
  }
  function closeModal() {
    disposeLocationPicker();
    clearChallenge();
    modal.classList.add('hidden');
    for (const child of document.body.children) if (child !== modal && !['SCRIPT','STYLE','DIALOG'].includes(child.tagName)) child.inert=false;
    lastFocus?.focus();
    document.body.style.overflow = '';
  }

  /* ---------------- shared form bits ---------------- */
  function field(labelText, input) {
    const wrap = el('label', 'block');
    const caption=el('span','block text-xs font-bold text-slate-600 mb-1',labelText);
    wrap.appendChild(caption);
    if (['INPUT','SELECT','TEXTAREA'].includes(input.tagName)) input.setAttribute('aria-label',labelText);
    wrap.appendChild(input);
    return wrap;
  }
  function textIn(ph, type = 'text') {
    const i = el('input', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500');
    i.type = type;
    if (ph) i.placeholder = ph;
    return i;
  }
  function parkSelect() {
    const sel = el('select', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
    sel.required=true;const placeholder=el('option','','اختر الحديقة أولًا');placeholder.value='';sel.append(placeholder);
    const names = state.parks.filter(p=>!p.id.startsWith("osm-")).sort((a, b) => (window.RPUI?.parkValue(a,'name')||a.name||'').localeCompare(window.RPUI?.parkValue(b,'name')||b.name||'',window.RPUI?.language||'ar'));
    for (const p of names) {
      const o = el('option', '', (p.name || '') + (p.district ? ' — ' + p.district : ''));
      window.RPUI?.bind(o,()=>window.RPUI.parkValue(p,'name')+(p.district?' — '+window.RPUI.parkValue(p,'district'):''));
      o.value = p.id;
      if (p.id === currentParkId) o.selected = true;
      sel.appendChild(o);
    }
    return sel;
  }
  function honeypot() {
    const wrap = el('div', 'hidden');
    wrap.setAttribute('aria-hidden', 'true');
    const i = el('input');
    i.type = 'text'; i.name = 'website'; i.tabIndex = -1; i.autocomplete = 'off';
    wrap.appendChild(i);
    return { wrap, input: i };
  }
  function submitBtn(label) {
    const b = el('button', 'w-full inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold px-4 py-2.5 rounded-xl transition');
    b.type = 'submit';
    b.innerHTML = '<i data-lucide="send" class="w-4 h-4"></i>';
    b.appendChild(el('span', '', label));
    return b;
  }
  function privacyNote() {
    const p=el('p','text-xs text-slate-600 leading-relaxed','');
    p.append(el('strong','block mb-1','اكتب عن الحديقة بس. ما تكتبش اسم شخص أو رقم تليفون أو إيميل أو عنوان خاص، سواء بياناتك أو بيانات حد تاني.'));
    const detail=el('details','rp-privacy-details'),summary=el('summary','','تفاصيل الخصوصية والنشر');detail.append(summary);const extra=el('span');detail.append(extra);p.append(detail);
    extra.append('المشاركة اختيارية. تظهر البيانات التي يعتمدها المشرف فقط. تستخدم Cloudflare للتحقق من الإرسال، وقد تعالج بيانات الاتصال خارج السعودية. ');
    const link=window.RP_PRIVACY_URL;
    extra.append(el('span','',' إذا أضفت نصًا لتقييمك، قد يظهر بعد الموافقة؛ ترك النص فارغًا لا يمنع إرسال النجوم. '));
    if (link) {const a=el('a','underline','إشعار الخصوصية');a.href=link;extra.append(a);}
    if(window.RP_MEMBERS_ENABLED===true){const hint=el('button','block underline mt-2',window.RPUI?.language==='en'?'Optional: sign in under Account before sending to earn points after approval.':'اختياري: سجّل دخولك من حسابي قبل الإرسال لتجمع نقاطًا بعد الاعتماد.');hint.type='button';hint.setAttribute('data-original-content','');hint.addEventListener('click',()=>window.RPApp?.openAccount());p.append(hint);}
    return p;
  }
  async function mountChallenge() {
    if (!TURNSTILE || !window.RP_PRIVACY_URL) return;
    const slot = el('div', 'mt-3'); bodyEl.appendChild(slot);
    try {
      if (!window.turnstile) widgetLoader ||= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.onload = resolve; script.onerror = reject; document.head.appendChild(script);
      });
      await widgetLoader;
      if (!slot.isConnected || modal.classList.contains('hidden')) return;
      widget = window.turnstile.render(slot, {sitekey:TURNSTILE,size:'flexible',theme:window.RPUI?.theme||'auto',language:window.RPUI?.language||'ar',action:'park_submission',callback:token=>{challenge=token;},'expired-callback':()=>{challenge='';},'error-callback':()=>{challenge='';}});
    } catch { if (slot.isConnected) slot.textContent='تعذر تحميل التحقق. أعد تحميل الصفحة وحاول مرة أخرى.'; }
  }
  async function submit(payload, btn, form) {
    if (!TURNSTILE || !window.RP_PRIVACY_URL) { notify('المشاركة غير متاحة حاليًا.'); return; }
    if (!challenge) { notify('أكمل خطوة التحقق أولًا.'); return; }
    payload.challenge = challenge;
    btn.disabled = true;
    try {
      const res = await (window.RPApp ? window.RPApp.submit(payload,API) : fetch(API + '/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }));
      const data = await res.json();
      if (widget !== null) { window.turnstile?.reset(widget); challenge=''; }
      if (!res.ok || !data.ok) {
        const msgs = {
          rate_limited: 'وصلت مقترحات كثيرة من هذا الجهاز مؤخرًا. جرّب لاحقًا.',
          unknown_park: 'الحديقة غير معروفة. حدّث الصفحة وحاول مجددًا.',
          links_not_allowed: 'لا يمكن تضمين روابط في نص التقييم.',
          bad_text: 'النص قصير جدًا أو طويل جدًا.',
          bad_region: 'اختر المنطقة من القائمة.',
          outside_riyadh: 'الإحداثيات خارج نطاق الرياض.',
          submissions_disabled: 'المشاركة متوقفة مؤقتًا. حاول لاحقًا.',
          invalid_park_label: 'اكتب اسم الحديقة فقط، من غير روابط أو بيانات شخصية.',
          login_required: 'جلسة الحساب انتهت. افتح إنجازاتي وسجّل الدخول ثم أعد الإرسال.',
          personal_data: 'احذف البريد الإلكتروني أو رقم الهاتف من نص التقييم.',
          challenge_required: 'التحقق لم يكتمل. حاول مرة أخرى.',
          bad_url: 'رابط الخريطة يجب أن يكون رابط خرائط جوجل.',
        };
        notify(msgs[data.error] || 'تعذر الإرسال. تحقق من الحقول وحاول مجددًا.');
        btn.disabled = false;
        return;
      }
      clearChallenge(); form.hidden=true;
      const ack=el('div','space-y-2 text-sm');ack.setAttribute('role','status');
      ack.append(el('p','font-bold','وصلت مشاركتك للمراجعة.'));
      if(data.linked)ack.append(el('p','',window.RPUI?.language==='en'?'Linked to your account. Eligible points are awarded after approval.':'اتربطت بحسابك. تُضاف النقاط المستحقة بعد الاعتماد.'));
      if(data.id){ack.append(el('p','','احتفظ بالمرجع لو احتجت تطلب حذف المشاركة:'),el('code','block break-all',data.id));}
      bodyEl.append(ack);
    } catch {
      if (widget !== null) { window.turnstile?.reset(widget); challenge=''; }
      notify('تعذر الاتصال بالخادم. تحقق من اتصالك وحاول مجددًا.');
      btn.disabled = false;
    }
  }

  /* ---------------- correction form ---------------- */
  function correctionForm() {
    const form = el('form', 'space-y-3');
    form.appendChild(el('p', 'text-xs text-slate-500 leading-relaxed', 'لاحظت معلومة غير صحيحة؟ اقترح التصحيح وسيراجعه المالك قبل نشره.'));
    const sel = parkSelect();
    const parkSearch=textIn('ابحث عن حديقة أو حي','search');parkSearch.setAttribute('aria-label','ابحث لاختيار الحديقة');
    const normalize=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f]/g,'').replace(/[أإآ]/g,'ا').replace(/[ةه]/g,'ه').replace(/[ىي]/g,'ي');
    parkSearch.addEventListener('input',()=>{const q=normalize(parkSearch.value);for(const option of sel.options)option.hidden=!!option.value&&!normalize(option.textContent).includes(q);sel.value='';});
    if(!currentParkId)form.append(field('ابحث لاختيار الحديقة',parkSearch));form.appendChild(field('الحديقة', sel));

    const fieldSel = el('select', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
    const editable=[['isFree','الدخول مجاني؟'],['feeSar','رسوم الدخول بالريال'],['hours24','مفتوحة 24 ساعة؟'],['fenced','مسوّرة؟'],['surface','أرضية الألعاب'],['shade','مظلة الألعاب']];
    if(nameCorrectionsEnabled)editable.unshift(['name','تصحيح اسم الحديقة']);
    for (const [k, label] of editable) {
      const o = el('option', '', label); o.value = k; fieldSel.appendChild(o);
    }
    form.appendChild(field('المعلومة المطلوب تصحيحها', fieldSel));

    const valueWrap = el('div');
    function renderValueInput() {
      valueWrap.textContent = '';
      valueWrap._english=null;
      const k = fieldSel.value;
      const park = state.parks.find(p => p.id === sel.value);
      const cur = park ? park[k] : null;
      let input;
      if(k==='name'){
        input=textIn('اسم الحديقة المقترح');input.required=true;input.minLength=2;input.maxLength=70;input.dir='auto';
        valueWrap.append(field('اسم الحديقة المقترح',input));
        const english=textIn('الاسم الإنجليزي المقترح (اختياري)');english.maxLength=70;english.dir='auto';
        valueWrap.append(field('الاسم الإنجليزي المقترح (اختياري)',english),el('p','text-xs text-slate-500','اكتب اسم الحديقة فقط، من غير روابط أو بيانات شخصية.'));
        valueWrap._input=input;valueWrap._english=english;
        return;
      } else if (k==='feeSar') { input=textIn('', 'number'); input.min='1';input.max='500';input.step='1';input.required=true; }
      else {
        input=el('select','w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
        const options=k==='shade'?[["present", "توجد مظلة (التغطية غير محددة)"], ["full", "مظلة تغطي كل الألعاب"], ["partial", "مظلة تغطي بعض الألعاب"], ["none", "ألعاب بلا مظلة"]]:k==='surface'?[['sand','رملية'],['rubber','ترتان/مطاطية']]:[['true','نعم'],['false','لا']];
        input.append(new Option('اختر الإجابة',''));input.required=true;
        for(const [v,l] of options) input.append(new Option(l,v));
      }
      valueWrap.appendChild(field('القيمة الصحيحة' + (cur !== null && cur !== undefined && cur !== '' ? ' (الحالية: ' + (k==='shade'?({"present": "توجد مظلة (التغطية غير محددة)", "full": "مظلة تغطي كل الألعاب", "partial": "مظلة تغطي بعض الألعاب", "none": "ألعاب بلا مظلة"}[cur]||cur):String(cur)).slice(0, 60) + ')' : ''), input));
      valueWrap._input = input;
    }
    fieldSel.addEventListener('change', renderValueInput);
    sel.addEventListener('change', renderValueInput);
    form.appendChild(valueWrap);
    renderValueInput();

    const hp = honeypot();
    form.appendChild(hp.wrap);
    const btn = submitBtn('إرسال التصحيح للمراجعة');
    form.appendChild(privacyNote());
    form.appendChild(btn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const k = fieldSel.value;
      let v = valueWrap._input.value;
      if (['isFree','hours24','fenced'].includes(k)) v=v==='true';
      if (k==='feeSar') v=Number(v);
      const fields={ [k]: v };
      if(k==='name'&&valueWrap._english?.value.trim())fields.nameEn=valueWrap._english.value.trim();
      submit({ type: 'correction', parkId: sel.value, fields, website: hp.input.value }, btn, form);
    });
    return form;
  }

  /* ---------------- new park form ---------------- */
  function newParkForm() {
    const form = el('form', 'space-y-3');
    form.appendChild(el('p', 'text-xs text-slate-500 leading-relaxed', 'تعرف حديقة عامة غير موجودة في الدليل؟ أضفها وسيراجعها المالك قبل نشرها.'));
    const name = textIn('اسم الحديقة');
    const district = textIn('الحي'); name.required=true; name.maxLength=80; district.required=true; district.maxLength=60;
    const region = el('select', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm');
    for (const r of REGIONS) { const o = el('option', '', r); o.value = r; region.appendChild(o); }
    let location = null;
    form.appendChild(field('اسم الحديقة', name));
    form.appendChild(field('الحي', district));
    form.appendChild(field('المنطقة', region));
    form.appendChild(el('p', 'text-xs font-bold text-slate-600', 'مكان الحديقة على الخريطة'));
    form.appendChild(el('p', 'text-xs text-slate-500', 'كبّر الخريطة واضغط على مكان الحديقة لوضع الدبوس. يمكنك سحب الدبوس لتعديل مكانه.'));
    const mapBox = el('div', 'rounded-xl border border-slate-300');
    mapBox.style.cssText = 'height:260px;position:relative;z-index:0;direction:ltr';
    mapBox.setAttribute('role', 'region');
    mapBox.setAttribute('aria-label', 'خريطة اختيار مكان الحديقة');
    form.appendChild(mapBox);
    const pickCenter = el('button', 'w-full border border-emerald-600 text-emerald-700 rounded-lg px-3 py-2 text-xs font-bold', 'وضع الدبوس في منتصف الخريطة');
    pickCenter.type = 'button';
    form.appendChild(pickCenter);
    const locateHere = el('button', 'w-full border border-emerald-600 text-emerald-700 rounded-lg px-3 py-2 text-xs font-bold', 'استخدم موقعي الحالي');
    locateHere.type = 'button';
    form.appendChild(locateHere);
    form.appendChild(el('p', 'text-xs text-slate-500', 'لو أنت في الحديقة أو جنبها، استخدم موقعك ثم حرّك الدبوس إلى مكان الحديقة بالضبط.'));
    const locationStatus = el('p', 'text-xs text-slate-600', 'لم يتم تحديد مكان الحديقة بعد.');
    locationStatus.setAttribute('role', 'status');
    locationStatus.setAttribute('aria-live', 'polite');
    form.appendChild(locationStatus);
    form._mountLocationPicker = () => {
      let picker = null, marker = null, active = true;
      const resize=()=>picker?.invalidateSize();
      const frame = requestAnimationFrame(() => {
        if (!mapBox.isConnected || modal.classList.contains('hidden')) return;
        if (!window.L) {
          locationStatus.textContent = 'تعذر تحميل الخريطة. أعد تحميل الصفحة وحاول مرة أخرى.';
          pickCenter.disabled = true;
          locateHere.disabled = true;
          return;
        }
        picker = L.map(mapBox, {center:[24.695,46.695],zoom:12,scrollWheelZoom:false,maxBounds:[[23.9,46.0],[25.3,47.6]],maxBoundsViscosity:1});
        window.RPMaps.attach(picker);
        const select = latlng => {
          if (latlng.lat < 23.9 || latlng.lat > 25.3 || latlng.lng < 46 || latlng.lng > 47.6) {
            locationStatus.textContent = 'اختر مكان الحديقة داخل نطاق الرياض.';
            if (marker && location) marker.setLatLng(location);
            return false;
          }
          location = {lat:Number(latlng.lat.toFixed(6)),lng:Number(latlng.lng.toFixed(6))};
          if (!marker) {
            marker = L.marker(location, {draggable:true,title:'مكان الحديقة المختار — اسحب لتغييره',alt:'دبوس مكان الحديقة'}).addTo(picker);
            marker.on('dragend', () => select(marker.getLatLng()));
          } else marker.setLatLng(location);
          locationStatus.textContent = 'تم تحديد مكان الحديقة. يمكنك نقل الدبوس بالضغط على مكان آخر أو سحبه.';
          return true;
        };
        if(location){select(location);picker.setView(location,16);}
        picker.on('click', e => select(e.latlng));
        pickCenter.onclick = () => select(picker.getCenter());
        locateHere.onclick = () => {
          if (!navigator.geolocation) { locationStatus.textContent = 'تحديد الموقع غير متاح في هذا المتصفح. اختر المكان على الخريطة.'; return; }
          locateHere.disabled = true;
          locationStatus.textContent = 'جاري تحديد موقعك. وافق على إذن الموقع في المتصفح.';
          navigator.geolocation.getCurrentPosition(position => {
            if (!active) return;
            locateHere.disabled = false;
            const point = {lat:position.coords.latitude,lng:position.coords.longitude};
            if (select(point)) {
              picker.setView(point, 17);
              locationStatus.textContent = `تم وضع الدبوس عند موقعك (دقة تقريبية ${Math.round(position.coords.accuracy)} متر). راجع مكان الحديقة وحرّك الدبوس إذا لزم.`;
            }
          }, error => {
            if (!active) return;
            locateHere.disabled = false;
            locationStatus.textContent = error.code === 1 ? 'لم يتم السماح بالموقع. يمكنك السماح به من المتصفح أو اختيار المكان على الخريطة.' : 'تعذر تحديد موقعك حاليًا. حاول مرة أخرى أو اختر المكان على الخريطة.';
          }, {enableHighAccuracy:true,timeout:15000,maximumAge:0});
        };
        mapBox.addEventListener('rpresize',resize);picker.invalidateSize();
      });
      disposeLocationPicker = () => {
        cancelAnimationFrame(frame);mapBox.removeEventListener('rpresize',resize);
        active = false;
        picker?.remove();
        pickCenter.onclick = null;
        locateHere.onclick = null;
        disposeLocationPicker = () => {};
      };
    };

    const hp = honeypot();
    form.appendChild(hp.wrap);
    const btn = submitBtn('إرسال الحديقة للمراجعة');
    form.appendChild(privacyNote());
    form.appendChild(btn);

    const panels=[el('section','rp-contribution-step'),el('section','rp-contribution-step'),el('section','rp-contribution-step')],locationStart=mapBox.previousElementSibling.previousElementSibling;
    let section=0;for(const child of [...form.children]){if(child===locationStart)section=1;if(child===hp.wrap)section=2;panels[section].append(child);}
    const progress=el('p','rp-step-status'),review=el('p','rp-new-park-review');panels[2].prepend(review);const nav=el('div','rp-social-actions'),back=el('button','', 'رجوع'),next=el('button','rp-app-primary','التالي');back.type=next.type='button';nav.append(back,next);let stage=0;
    const gotoStep=n=>{stage=n;panels.forEach((p,i)=>p.hidden=i!==n);back.hidden=n===0;next.hidden=n===2;progress.textContent=(window.RPUI?.language==='en'?['1 of 3 · Park details','2 of 3 · Place the pin','3 of 3 · Review and send']:['١ من ٣ · بيانات الحديقة','٢ من ٣ · مكان الحديقة','٣ من ٣ · المراجعة والإرسال'])[n];review.textContent=[name.value,district.value,region.value].join(' · ');if(n===1)requestAnimationFrame(()=>mapBox.dispatchEvent(new Event('rpresize')));progress.scrollIntoView({block:'start'});};
    next.onclick=()=>{if(stage===0&&(!name.reportValidity()||!district.reportValidity()))return;if(stage===1&&!location){locationStatus.textContent='اختر مكان الحديقة على الخريطة قبل الإرسال.';pickCenter.focus();return;}gotoStep(stage+1);};back.onclick=()=>gotoStep(stage-1);form.append(progress,...panels,nav);gotoStep(0);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if(stage!==2){next.click();return;}
      if (!location) {
        locationStatus.textContent = 'اختر مكان الحديقة على الخريطة قبل الإرسال.';
        pickCenter.focus();
        return;
      }
      submit({
        type: 'new_park',
        park: {
          name: name.value, district: district.value, region: region.value,
          lat: location.lat, lng: location.lng,
        },
        website: hp.input.value,
      }, btn, form);
    });
    return form;
  }

  /* ---------------- review form ---------------- */
  function reviewForm() {
    const form = el('form', 'space-y-3');
    form.appendChild(el('p', 'text-xs text-slate-500 leading-relaxed', 'قيّم حديقة زرتها. يظهر تقييمك في قسم «تقييمات الزوار» بعد موافقة المالك، وتبقى التقييمات السابقة منفصلة. الزيارة يذكرها صاحب التقييم ولم نتحقق منها ميدانيًا.'));
    const sel = parkSelect();
    const parkSearch=textIn('ابحث عن حديقة أو حي','search');parkSearch.setAttribute('aria-label','ابحث لاختيار الحديقة');
    const normalize=x=>String(x||'').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f]/g,'').replace(/[أإآ]/g,'ا').replace(/[ةه]/g,'ه').replace(/[ىي]/g,'ي');
    parkSearch.addEventListener('input',()=>{const q=normalize(parkSearch.value);for(const option of sel.options)option.hidden=!!option.value&&!normalize(option.textContent).includes(q);sel.value='';});
    if(!currentParkId)form.append(field('ابحث لاختيار الحديقة',parkSearch));form.appendChild(field('الحديقة', sel));

    let rating = 0;
    const starsRow = el('div', 'rp-rating-stars flex gap-1');
    const stars = [];
    for (let i = 1; i <= 5; i++) {
      const s = el('button', 'text-2xl leading-none text-slate-300 transition', '★');
      s.type = 'button'; s.setAttribute('aria-label',`${i} من 5`); s.setAttribute('aria-pressed','false');
      s.addEventListener('click', () => {
        rating = i; stars.forEach((st,idx)=>st.setAttribute('aria-pressed',String(idx+1===rating)));
        stars.forEach((st, idx) => st.className = 'text-2xl leading-none transition ' + (idx < rating ? 'text-amber-500' : 'text-slate-300'));
      });
      stars.push(s);
      starsRow.appendChild(s);
    }
    form.appendChild(field('تقييمك', starsRow));

    const text = el('textarea', 'w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm h-20');
    text.minLength=10; text.maxLength=300;
    text.placeholder = 'اختياري: اكتب عن الحديقة فقط، من غير أسماء أو اتصالات أو روابط.';
    form.appendChild(field('تقييمك النصي', text));

    const hp = honeypot();
    form.appendChild(hp.wrap);
    const btn = submitBtn('إرسال التقييم للمراجعة');
    form.appendChild(privacyNote());
    form.appendChild(btn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!rating) { notify('اختر عدد النجوم أولًا'); return; }
      submit({ type: 'review', parkId: sel.value, rating, text: text.value, website: hp.input.value }, btn, form);
    });
    return form;
  }

  async function openReviews(id) {
    openModal('review', id);
    const box = el('section','space-y-2 mb-4');
    box.appendChild(el('h3','font-bold text-sm','آخر تقييمات زوار الدليل')); bodyEl.prepend(box);
    try {
      const res = await fetch(API + '/api/public/reviews/' + encodeURIComponent(id));
      const data = await res.json(); if (!res.ok || !Array.isArray(data.reviews)) throw new Error();
      for (const r of data.reviews) {
        const row = el('article','bg-slate-50 rounded-xl px-3 py-2 text-sm break-words');
        const original=el('p','mt-1',r.text);original.dataset.originalContent='';original.dir='auto';
        row.append(el('strong','text-teal-700',`${r.author} · ${r.rating}/5`),el('span','block text-xs text-slate-500','تعليق الزائر (بلغته الأصلية)'),original); box.appendChild(row);
      }
    } catch { box.appendChild(el('p','text-sm','تعذر تحميل التقييمات الآن.')); }
  }
  document.addEventListener('click', e => {
    const target = e.target.closest('[data-rp-action]'); if (!target) return;
    const { rpAction, parkId } = target.dataset;
    if (parkId.startsWith('osm-')) { openModal('new_park'); return; }
    if (!state.parks.some(p=>p.id===parkId)) return;
    if (rpAction==='read') openReviews(parkId); else if (['correction','review'].includes(rpAction)) openModal(rpAction,parkId);
  }, true);
  document.addEventListener('keydown', e=>{
    if (!modal || modal.classList.contains('hidden')) return;
    if (e.key==='Escape') { e.preventDefault(); closeModal(); }
    if (e.key==='Tab') {
      const items = [...modal.querySelectorAll('button,input,select,textarea,iframe')].filter(x=>!x.disabled && x.tabIndex>=0 && x.getClientRects().length);
      const first=items[0], last=items.at(-1);
      if (e.shiftKey && document.activeElement===first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement===last) { e.preventDefault(); first?.focus(); }
    }
  });
  /* ---------------- boot ---------------- */
  buildModal();
  for(const event of ['rpthemechange','rplanguagechange'])window.addEventListener(event,()=>{if(!modal.classList.contains('hidden')){clearChallenge();mountChallenge();}});
  window.RPCommunity = { openCorrection: (id) => openModal('correction', id), openAdd: () => openModal('new_park') };
  const headerBtn = document.getElementById('communityBtn');
  if (headerBtn) headerBtn.addEventListener('click', () => openModal('new_park'));
  if (location.hash === '#share') openModal('new_park');
  applyOverlay();
})();
