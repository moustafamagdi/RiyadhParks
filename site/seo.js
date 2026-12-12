/* Language links use separate, crawlable pages; theme is shared with the map. */
(() => {
  let theme;try{theme=localStorage.getItem('rp-theme');}catch{}
  if(!['light','dark'].includes(theme))theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  const apply=()=>{document.documentElement.dataset.theme=theme;const b=document.getElementById('seoTheme');if(b){b.textContent=document.documentElement.lang==='en'?(theme==='dark'?'☀ Light mode':'☾ Dark mode'):(theme==='dark'?'☀ الوضع الفاتح':'☾ الوضع الداكن');b.setAttribute('aria-pressed',String(theme==='dark'));}};
  apply();document.getElementById('seoTheme')?.addEventListener('click',()=>{theme=theme==='dark'?'light':'dark';try{localStorage.setItem('rp-theme',theme);}catch{}apply();});
})();
