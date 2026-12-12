/* Aggregate action counts only: no cookies, persistent visitor ID or device location. */
(() => {
  const recent=new Map();
  window.RPAnalytics={track(event,parkId){
    if(navigator.globalPrivacyControl===true||navigator.doNotTrack==='1')return;
    if(!['park_open','directions_click'].includes(event)||typeof parkId!=='string')return;
    const api=(window.RP_API_BASE||'').replace(/\/+$/,'');if(!api)return;
    const key=event+':'+parkId,now=Date.now();
    if(now-(recent.get(key)||0)<30000)return; // renderer refreshes are not new actions
    recent.set(key,now);
    for(const [id,time] of recent)if(now-time>30000)recent.delete(id);
    fetch(api+'/api/analytics/events',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',keepalive:true,body:JSON.stringify({event,parkId})}).catch(()=>{});
  }};
  for(const name of ['click','auxclick'])document.addEventListener(name,event=>{
    if(name==='auxclick'&&event.button!==1)return;
    const link=event.target.closest?.('a[data-analytics-park]');
    if(link)window.RPAnalytics.track('directions_click',link.dataset.analyticsPark);
  },{capture:true});
})();
