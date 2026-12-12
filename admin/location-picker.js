'use strict';
// Maps stay behind the same Access boundary as the rest of the owner UI.
function adminLocationPicker(initial, onChange) {
  const wrap = document.createElement('div'); wrap.className = 'sm:col-span-2 space-y-2';
  const toggle = document.createElement('button'); toggle.type = 'button';
  toggle.className = 'border border-emerald-600 text-emerald-700 rounded-lg px-3 py-2 text-xs font-bold';
  toggle.textContent = 'تعديل موقع الحديقة على الخريطة'; wrap.append(toggle);
  let map;
  toggle.onclick = () => {
    if (map) { map.invalidateSize(); return; }
    const help = document.createElement('p'); help.className = 'text-xs text-slate-600';
    help.textContent = 'اضغط على المكان الصحيح أو اسحب الدبوس. لا يُحفظ الموقع إلا عند الحفظ أو الموافقة والنشر.';
    const box = document.createElement('div'); box.style.cssText = 'height:280px;position:relative;z-index:0;direction:ltr';
    box.setAttribute('role','region'); box.setAttribute('aria-label','خريطة تعديل مكان الحديقة');
    const status = document.createElement('p'); status.className='text-xs text-slate-600'; status.setAttribute('role','status');
    const center = document.createElement('button'); center.type='button'; center.className=toggle.className; center.textContent='وضع الدبوس في منتصف الخريطة';
    const reset = document.createElement('button'); reset.type='button'; reset.className=toggle.className; reset.textContent='استعادة الموقع الأصلي';
    wrap.append(help,box,center,reset,status);
    if (!window.L) { status.textContent='تعذر تحميل الخريطة. أعد تحميل الصفحة.'; return; }
    map=L.map(box,{center:[initial.lat,initial.lng],zoom:16,scrollWheelZoom:false,maxBounds:[[23.9,46],[25.3,47.6]],maxBoundsViscosity:1});
    L.tileLayer('https://services.arcgisonline.com/arcgis/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{attribution:'Tiles &copy; Esri',maxZoom:19}).addTo(map);
    let selected={lat:initial.lat,lng:initial.lng};
    const marker=L.marker(selected,{draggable:true,title:'اسحب لتعديل مكان الحديقة',alt:'دبوس موقع الحديقة'}).addTo(map);
    function select(p) {
      if(p.lat<23.9||p.lat>25.3||p.lng<46||p.lng>47.6) {marker.setLatLng(selected);status.textContent='اختر مكانًا داخل نطاق الرياض.';return;}
      selected={lat:Number(p.lat.toFixed(6)),lng:Number(p.lng.toFixed(6))};marker.setLatLng(selected);onChange(selected);
      status.textContent='تم تعديل الدبوس. احفظ التعديلات أو وافق على المشاركة لتثبيت الموقع.';
    }
    map.on('click',e=>select(e.latlng));marker.on('dragend',()=>select(marker.getLatLng()));
    center.onclick=()=>select(map.getCenter());
    reset.onclick=()=>{selected={lat:initial.lat,lng:initial.lng};marker.setLatLng(selected);onChange(selected);map.setView(selected,16);status.textContent='تمت استعادة الموقع الأصلي.';};
    const resize=new ResizeObserver(()=>map.invalidateSize());resize.observe(box);
    const cleanup=new MutationObserver(()=>{if(!wrap.isConnected){cleanup.disconnect();resize.disconnect();map.remove();}});
    cleanup.observe(document.body,{childList:true,subtree:true});
  };
  return wrap;
}
