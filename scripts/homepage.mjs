import {escapeHtml as esc} from './seo.mjs';
import parkSort from '../site/park-sort.cjs';
import parkFacts from '../site/park-facts.cjs';

// The first catalogue page is useful before JavaScript loads, including for
// crawlers. The interactive renderer replaces it when filters become ready.
const labels={walking:'مضمار مشي',kids:'ألعاب أطفال',cycling:'مسار دراجات',sports:'ملاعب رياضية',water:'بحيرة / نوافير',restrooms:'دورات مياه',parking:'مواقف سيارات',food:'مقاهي / أكشاك',accessible:'ذوي الإعاقة',fenced:'مسوّرة (بسور)',rubber:'ألعاب ترتان/مطاطية'};
export function homepageCards(parks,popularity){
  return [...parks].sort((a,b)=>parkSort.comparePopularity(a,b,popularity)).slice(0,50).map(p=>{
    const details='/parks/'+encodeURIComponent(p.id)+'/',map='https://www.google.com/maps/dir/?api=1&destination='+Number(p.lat)+','+Number(p.lng);
    const features=(p.features||[]).slice(0,3).filter(k=>labels[k]).map(k=>`<span class="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">${esc(labels[k])}</span>`).join('');
    return `<article class="rp-park-card p-3 rounded-xl border transition cursor-pointer border-slate-200 bg-white hover:border-emerald-300 hover:shadow-sm">
      <div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="flex items-center gap-1.5 flex-wrap"><h2 class="text-sm font-bold text-slate-900">${esc(p.name)}</h2><button type="button" class="rp-favorite-button" data-rp-favorite="${esc(p.id)}" aria-label="حفظ الحديقة في المفضلة" aria-pressed="false">♡</button></div><p class="text-xs text-slate-500 mt-0.5">${esc(p.district)} • ${esc(p.region)}</p></div><div class="text-left shrink-0">${p.rating?`<div class="rp-park-rating text-xs font-bold text-amber-700" title="تقييم من البيانات الأساسية، وليس تقييمات زوار الدليل">★ ${esc(p.rating)}</div>`:''}</div></div>
      <div class="flex flex-wrap items-center gap-1.5 mt-2.5 text-[11px]"><span class="px-2 py-0.5 rounded-full font-semibold ${p.isFree?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}">${esc(p.feeText)}</span><span class="text-slate-500">${esc(parkFacts.hoursLabel(p))}</span></div>
      <div class="flex flex-wrap gap-1 mt-2.5">${features}</div>
      <div class="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-slate-100"><a href="/?park=${encodeURIComponent(p.id)}" class="park-map-btn text-[11px] font-semibold text-emerald-700 py-1">عرض على الخريطة</a><a aria-label="تفاصيل الحديقة: ${esc(p.name)}" class="park-detail-link text-[11px] font-semibold text-emerald-700 py-1" href="${details}">تفاصيل الحديقة</a><a href="${esc(map)}" data-analytics-park="${esc(p.id)}" aria-label="الاتجاهات إلى ${esc(p.name)}" target="_blank" rel="noopener noreferrer" class="park-dir-link inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-emerald-700"><i data-lucide="external-link" class="w-3 h-3"></i><span>الاتجاهات</span></a></div>
    </article>`;
  }).join('')+'<a class="rp-action-link block text-center py-2.5 text-sm font-semibold text-emerald-700" href="/parks/">تصفح كل حدائق الرياض حسب الحي</a>';
}
