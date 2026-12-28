/* Shared by the public browser UI and the offline catalogue build. */
(() => {
  const shadeLabels=Object.freeze({"present": ["توجد مظلة (التغطية غير محددة)", "Canopy present (coverage unknown)"], "full": ["مظلة تغطي كل الألعاب", "Full canopy coverage"], "partial": ["مظلة تغطي بعض الألعاب", "Partial canopy coverage"], "none": ["ألعاب بلا مظلة", "No playground canopy"]});
  const labels=Object.freeze({...shadeLabels,fenced:['مسوّرة','Fenced'],unfenced:['غير مسوّرة','Not fenced'],sand:['أرضية ألعاب رملية','Sand playground'],rubber:['أرضية ألعاب ترتان','Rubber playground']});
  const isSafety=key=>Object.hasOwn(labels,key);
  function read(park){
    const tags=Array.isArray(park.features)?park.features:[];
    const amenities=[...new Set(tags)].filter(key=>!isSafety(key));
    // Explicit approved facts win over legacy tags. Unknown is never treated as No.
    const fence=park.fenced===true?'fenced':park.fenced===false?'unfenced':park.fenced==null&&tags.includes('fenced')?'fenced':null;
    const surface=park.surface==='sand'||park.surface==='rubber'?park.surface:park.surface==null&&tags.includes('rubber')?'rubber':null;
    const shade=Object.hasOwn(shadeLabels,park.shade)?park.shade:null;
    return {amenities,fence,surface,shade};
  }
  // Legacy flags and day-specific text are not evidence of an all-week schedule.
  const normalizeHours=value=>typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
  const isAllWeek=value=>/^(?:24\s*\/\s*7|open 24 hours (?:daily|every day)|24 hours (?:daily|every day)|مفتوح(?:ة)? 24 ساعة (?:يومي[ًاا]+|كل يوم|طوال أيام الأسبوع)|نعمل على مدار 24 ساعة (?:يومي[ًاا]+|كل يوم|طوال أيام الأسبوع))$/u.test(normalizeHours(value));
  function validHoursDate(value) {
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const date=new Date(value+'T00:00:00Z');
    return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value&&value<=new Date().toISOString().slice(0,10);
  }
  function hasVerified24Hours(park) {
    return park?.hours24===true&&isAllWeek(park.hoursText)&&
      (!normalizeHours(park.hoursTextEn)||isAllWeek(park.hoursTextEn))&&
      typeof park.hoursSource==='string'&&park.hoursSource.trim().length>=3&&validHoursDate(park.hoursVerifiedOn);
  }
  function hoursLabel(park,en=false,translate=x=>x) {
    if(hasVerified24Hours(park))return en?'Open 24 hours daily; confirm before visiting':'مفتوحة 24 ساعة يوميًا؛ تحقق قبل الزيارة';
    const text=String(park?.hoursText??'').trim(),normalized=normalizeHours(text);
    const unknown=en?'Opening hours unconfirmed':'المواعيد غير مؤكدة';
    if(!normalized||isAllWeek(text)||/^(?:مفتوح(?:ة)? 24 ساعة|نعمل على مدار 24 ساعة|open 24 hours|24 hours)$/.test(normalized))return unknown;
    // Preserve partial/finite schedules, but not source/access labels.
    const partial=/^(?:السبت|الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|saturday|sunday|monday|tuesday|wednesday|thursday|friday|mo|tu|we|th|fr|sa|su)\b|^(?:السبت|الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة)\s*:/iu.test(text);
    const timed=/\d{1,2}[:.]\d{2}\s*(?:[صم]|AM|PM)?\s*[–—-]\s*\d{1,2}[:.]\d{2}/i.test(text)||/^(?:مغلق(?:ة)?|closed)$/i.test(text);
    if(!partial&&!timed)return unknown;
    // Render the canonical schedule, not a possibly stale translation.
    const fromArabic=x=>x.replace(/السبت/g,'Saturday').replace(/الأحد|الاحد/g,'Sunday').replace(/الاثنين|الإثنين/g,'Monday').replace(/الثلاثاء/g,'Tuesday').replace(/الأربعاء|الاربعاء/g,'Wednesday').replace(/الخميس/g,'Thursday').replace(/الجمعة/g,'Friday').replace(/نعمل على مدار 24 ساعة/g,'Open 24 hours').replace(/مغلق(?:ة)?/g,'Closed').replace(/(\d)\s*ص(?=\s|$|[–—-])/g,'$1 AM').replace(/(\d)\s*م(?=\s|$|[–—-])/g,'$1 PM');
    const display=en?fromArabic(String(translate(text))):text;
    if(en&&/[\u0600-\u06ff]/.test(display))return unknown; // Don't leak untranslated catalogue text into English UI.
    if(partial)return display+(en?'; other days unconfirmed':'؛ باقي الأيام غير مؤكدة');
    return display+(en?'; confirm before visiting':'؛ تحقق قبل الزيارة');
  }
  // On a new schedule, stale translated text and stale evidence must not survive.
  function applyParkOverlay(park,delta) {
    if(Object.hasOwn(delta,'hoursText')&&!Object.hasOwn(delta,'hoursTextEn'))delete park.hoursTextEn;
    if(['hours24','hoursText','hoursTextEn'].some(k=>Object.hasOwn(delta,k))&&
       (!Object.hasOwn(delta,'hoursSource')||!Object.hasOwn(delta,'hoursVerifiedOn'))) {
      delete park.hoursSource;delete park.hoursVerifiedOn;
    }
    return Object.assign(park,delta);
  }
  const api=Object.freeze({labels,read,hasVerified24Hours,hoursLabel,validHoursDate,applyParkOverlay});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.RPFacilityFacts=api;
})();
