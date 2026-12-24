/* One navigation model for the catalogue, crawlable details and installed app. */
(() => {
  const en=()=>document.documentElement.lang==='en', text=(ar,eng)=>en()?eng:ar;
  const make=(tag,cls)=>{const e=document.createElement(tag);e.className=cls;return e;};
  const tools=document.querySelector('.rp-app-tools');if(!tools)return;
  const header=document.querySelector('header')||document.body;
  const dock=header.querySelector('.rp-header-dock')||make('div','rp-header-dock');header.append(dock);
  const more=dock.querySelector('.rp-more')||make('button','rp-more');more.type='button';dock.append(more);
  const notifications=document.getElementById('rpNotifications');if(notifications)dock.prepend(notifications);
  const settings=make('dialog','rp-app-dialog rp-settings');settings.setAttribute('data-original-content','');
  const head=make('div','rp-app-dialog-head'),title=make('h2',''),close=make('button','rp-app-close');title.id='rpSettingsTitle';settings.setAttribute('aria-labelledby',title.id);close.type='button';close.textContent='×';head.append(title,close);
  const content=make('div','rp-app-content rp-settings-content');settings.append(head,content);document.body.append(settings);
  const preferences=document.querySelector('.rp-preferences');if(preferences)content.append(preferences);
  const seoTheme=document.getElementById('seoTheme');if(seoTheme)content.append(seoTheme);
  const languageLink=header.querySelector('a[hreflang]');if(languageLink)content.append(languageLink);
  for(const id of ['rpShare']){const b=document.getElementById(id);if(b)content.append(b);}
  const contribute=document.getElementById('communityBtn');if(contribute)content.prepend(contribute);
  if(!header.classList.contains('rp-site-header')){const links=header.querySelector('nav:not(.rp-app-tools)');if(links)content.append(links);header.classList.add('rp-simple-header');}
  const leaderboard=document.getElementById('rpLeaderboard');if(leaderboard)content.append(leaderboard);
  more.onclick=()=>settings.showModal();close.onclick=()=>settings.close();settings.addEventListener('close',()=>{if(document.activeElement===document.body)more.focus();});
  content.addEventListener('click',e=>{if(e.target.closest('#communityBtn,#rpShare,#rpLeaderboard'))settings.close();},true);
  const nav=document.querySelector('.rp-primary-nav')||make('nav','rp-primary-nav');nav.setAttribute('data-original-content','');
  const explore=make('a','');explore.href=en()?'/?lang=en':'/';explore.id='rpExplore';nav.append(explore);
  const icons={rpExplore:'M21 21l-5-5M19 10a9 9 0 1 1-18 0 9 9 0 0 1 18 0',rpFavorites:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8',rpTrips:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',rpAccount:'M20 21v-2a7 7 0 0 0-14 0v2M17 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0'};
  for(const id of ['rpFavorites','rpTrips','rpAccount']){const b=document.getElementById(id);if(b)nav.append(b);}
  document.body.append(nav);tools.hidden=true;window.addEventListener('rpappopened',()=>{const screen=document.querySelector('.rp-app-dialog:not(.rp-settings)[open]');if(screen)screen.append(nav);});explore.addEventListener('click',e=>{const screen=nav.closest('dialog');if(screen&&location.pathname==='/'){e.preventDefault();screen.close();}});
  const labels=()=>{more.textContent=text('المزيد','More');title.textContent=text('المزيد والإعدادات','More and settings');close.setAttribute('aria-label',text('إغلاق','Close'));nav.setAttribute('aria-label',text('التنقل الرئيسي','Main navigation'));explore.href=en()?'/?lang=en':'/';
    for(const [id,ar,eng] of [['rpExplore','استكشف','Explore'],['rpFavorites','المفضلة','Favorites'],['rpTrips','الطلعات','Outings'],['rpAccount','حسابي','Account']]){const b=document.getElementById(id);if(!b)continue;b.textContent=text(ar,eng);const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v]of Object.entries({viewBox:'0 0 24 24',width:'22',height:'22',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(k,v);const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',icons[id]);icon.append(path);b.prepend(icon);}
  };
  const active=view=>{for(const b of nav.children){const yes=b.id===(view==='favorites'?'rpFavorites':view==='social'?'rpTrips':view==='account'||view==='leaderboard'?'rpAccount':'rpExplore');if(yes)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}};
  labels();active('explore');window.addEventListener('rplanguagechange',labels);window.addEventListener('rpnavlabels',labels);window.addEventListener('rpappview',e=>active(e.detail));
  document.addEventListener('close',e=>{if(e.target.classList?.contains('rp-app-dialog')&&e.target!==settings&&!e.target.open){document.body.append(nav);active('explore');}},true);
  const install=document.getElementById('rpInstall');if(install){
    const mainActions=document.querySelector('.rp-site-header .rp-header-actions');
    const update=()=>{const ready=install.classList.contains('rp-update-available');
      if(ready){if(install.parentElement!==dock)dock.append(install);}
      else if(mainActions){if(install.parentElement!==mainActions)mainActions.insertBefore(install,mainActions.querySelector('.rp-location-controls'));}
      else if(install.parentElement!==tools)tools.append(install);
    };
    new MutationObserver(update).observe(install,{attributes:true,attributeFilter:['class']});update();
  }
})();
