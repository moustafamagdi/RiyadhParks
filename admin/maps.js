/* Shared Leaflet basemaps: real dark cartography, or unfiltered satellite imagery. */
window.RPMaps={attach(map){
  const root='https://services.arcgisonline.com/arcgis/rest/services/';
  const tile=(service,attribution,options={})=>L.tileLayer(root+service+'/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution,...options});
  const street=tile('World_Street_Map','Tiles &copy; Esri');
  const dark=L.layerGroup([
    tile('Canvas/World_Dark_Gray_Base','Esri, HERE, Garmin, &copy; OpenStreetMap contributors'),
    tile('Canvas/World_Dark_Gray_Reference','',{pane:'overlayPane'}),
  ]);
  const satellite=tile('World_Imagery','Esri, Vantor, Earthstar Geographics, GIS User Community');
  let mode='street',active;
  try{if(localStorage.getItem('rp-basemap')==='satellite')mode='satellite';}catch{}
  const control=L.control({position:'topright'});
  let streetButton,satelliteButton;
  function update(){
    const next=mode==='satellite'?satellite:(document.documentElement.dataset.theme==='dark'?dark:street);
    if(active!==next&&map.getContainer().getClientRects().length){if(active)map.removeLayer(active);next.addTo(map);active=next;}
    map.getContainer().dataset.basemap=mode;
    map.getContainer().dataset.mapPalette=mode==='satellite'?'natural':(document.documentElement.dataset.theme||'light');
    if(streetButton){
      streetButton.textContent=window.RPUI?.t('خريطة')||'خريطة';satelliteButton.textContent=window.RPUI?.t('صور أقمار صناعية')||'صور أقمار صناعية';
      streetButton.setAttribute('aria-pressed',String(mode==='street'));satelliteButton.setAttribute('aria-pressed',String(mode==='satellite'));
    }
  }
  control.onAdd=()=>{
    const wrap=L.DomUtil.create('div','rp-basemap-control');wrap.setAttribute('role','group');wrap.setAttribute('aria-label',window.RPUI?.t('نوع الخريطة')||'نوع الخريطة');
    for(const value of ['street','satellite']){
      const button=document.createElement('button');button.type='button';wrap.append(button);
      if(value==='street')streetButton=button;else satelliteButton=button;
      button.onclick=()=>{mode=value;try{localStorage.setItem('rp-basemap',mode);}catch{}update();};
    }
    L.DomEvent.disableClickPropagation(wrap);L.DomEvent.disableScrollPropagation(wrap);update();return wrap;
  };
  control.addTo(map);update();
  const resize=new ResizeObserver(()=>update());resize.observe(map.getContainer());
  window.addEventListener('rpthemechange',update);window.addEventListener('rplanguagechange',update);
  map.once('unload',()=>{resize.disconnect();window.removeEventListener('rpthemechange',update);window.removeEventListener('rplanguagechange',update);});
}};
