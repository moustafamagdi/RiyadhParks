/* Shared presentation localization. Canonical form values and stored data stay unchanged. */
(() => {
  'use strict';
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key,value) => { try { localStorage.setItem(key,value); } catch {} };
  let language = new URLSearchParams(location.search).get('lang') || read('rp-language') || 'ar';
  language = language === 'en' ? 'en' : 'ar';
  let theme = read('rp-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  theme=theme==='dark'?'dark':'light';
  const phrases = new Map(Object.entries(window.RP_EN || {}));
  let fragments;
  const englishCache=new Map();
  function fragmentPattern() {
    if(fragments)return fragments;
    const patterns=[...phrases].filter(([ar])=>ar.length>1&&/[\u0600-\u06ff]/.test(ar)).sort((a,b)=>b[0].length-a[0].length).map(([ar])=>{
      const escaped=ar.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const left=/^[\p{L}\p{M}\p{N}]/u.test(ar)?'(?<![\\p{L}\\p{M}\\p{N}])':'';
      const right=/[\p{L}\p{M}\p{N}]$/u.test(ar)?'(?![\\p{L}\\p{M}\\p{N}])':'';
      return left+escaped+right;
    });
    fragments=new RegExp(patterns.join('|'),'gu');return fragments;
  }
  function english(value) {
    const text=String(value ?? '');
    if(!/[\u0600-\u06ff]/.test(text))return text;
    if(englishCache.has(text))return englishCache.get(text);
    if(phrases.has(text)) return phrases.get(text);
    const trimmed=text.trim();
    if(phrases.has(trimmed)) return text.replace(trimmed,phrases.get(trimmed));
    // Presentation strings emitted by the existing map and moderation renderers.
    const patterns=[
      [/^(\d+) من (\d+) حديقة$/,(_,n,total)=>`${n} of ${total} parks`],
      [/^عرض ([\d,]+) حديقة مطابقة$/,(_,n)=>`${n} matching parks`],
      [/^عرض المزيد \((\d+) حديقة أخرى\)$/,(_,n)=>`Show more (${n} more parks)`],
      [/^كل الأحياء \((\d+)\)$/,(_,n)=>`All districts (${n})`],
      [/^(\d+) من 5$/,(_,n)=>`${n} out of 5`],
      [/^حديقة عامة مسجلة في أمانة منطقة الرياض بمساحة ([\d,]+) م²\.$/,(_,area)=>`Public park listed by Riyadh Municipality, covering ${area} m².`],
      [/^تم وضع الدبوس عند موقعك \(دقة تقريبية (\d+) متر\)\. راجع مكان الحديقة وحرّك الدبوس إذا لزم\.$/,(_,m)=>`Pin placed at your location (approximately ${m} m accuracy). Check the park location and move the pin if needed.`],
      [/^أقرب حديقة مطابقة هي "(.+)" \(([\d.]+) كم\)$/,(_,name,km)=>`The nearest matching park is "${english(name)}" (${km} km).`],
    ];
    for(const [pattern,replace] of patterns) if(pattern.test(trimmed)) return text.replace(trimmed,trimmed.replace(pattern,replace));
    // One pass over the original string; generated translations are never re-translated.
    const result=text.replace(fragmentPattern(),matched=>phrases.get(matched));
    const output=result.replace(/([\d,.]+)\s*م²/g,'$1 m²').replace(/([\d.]+)\s*كم/g,'$1 km').replace(/([\d.]+)\s*ريال/g,'SAR $1').replace(/السبت:/g,'Saturday:').replace(/(\d)\s*ص(?=\s|$|[)–—])/g,'$1 AM').replace(/(\d)\s*م(?=\s|$|[)–—])/g,'$1 PM');
    if(englishCache.size>3000)englishCache.clear();englishCache.set(text,output);return output;
  }
  const texts=new WeakMap(), attributes=new WeakMap(), bound=new WeakMap();
  const ignored=node=>node.parentElement?.closest('script,style,textarea,[data-original-content],[data-localized-content],.rp-preferences');
  function translateText(node) {
    if(language==='ar'&&!texts.has(node))return;
    if(ignored(node))return;
    const old=texts.get(node), current=node.nodeValue;
    const source=old&&current===old.output?old.source:current;
    const output=language==='en'?english(source):source;
    texts.set(node,{source,output});if(current!==output)node.nodeValue=output;
  }
  function translateElement(element) {
    if(bound.has(element)){const value=String(bound.get(element)());if(element.textContent!==value)element.textContent=value;return;}
    if(language==='ar'&&!attributes.has(element))return;
    if(element.closest('script,style,textarea,[data-original-content],.rp-preferences'))return;
    const saved=attributes.get(element)||{};
    for(const key of ['title','placeholder','aria-label','alt']) {
      const current=element.getAttribute(key);if(current===null)continue;
      const old=saved[key],source=old&&current===old.output?old.source:current;
      const output=language==='en'?english(source):source;saved[key]={source,output};
      if(current!==output)element.setAttribute(key,output);
    }
    attributes.set(element,saved);
  }
  function translate(root=document.documentElement) {
    if(root.nodeType===Node.TEXT_NODE){translateText(root);return;}
    if(root.nodeType!==Node.ELEMENT_NODE)return;
    translateElement(root);
    if(root.matches('script,style,textarea,[data-original-content],.rp-preferences'))return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{acceptNode:node=>node.nodeType===Node.ELEMENT_NODE&&node.matches('script,style,textarea,[data-original-content],.rp-preferences')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
    let node;while((node=walker.nextNode()))node.nodeType===Node.TEXT_NODE?translateText(node):translateElement(node);
  }
  let langButton,themeButton;
  function apply() {
    document.documentElement.lang=language;document.documentElement.dir=language==='en'?'ltr':'rtl';
    document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;
    document.querySelector('.rp-preferences')?.setAttribute('aria-label',language==='en'?'Language and appearance':'اللغة والمظهر');
    if(langButton){langButton.textContent=language==='en'?'العربية':'English';langButton.setAttribute('aria-label',language==='en'?'Switch to Arabic':'التبديل إلى الإنجليزية');langButton.lang=language==='en'?'ar':'en';}
    if(themeButton){themeButton.textContent=language==='en'?(theme==='dark'?'☀ Light mode':'☾ Dark mode'):(theme==='dark'?'☀ الوضع الفاتح':'☾ الوضع الداكن');themeButton.setAttribute('aria-pressed',String(theme==='dark'));}
  }
  apply();
  const nativeConfirm=window.confirm.bind(window);window.confirm=message=>nativeConfirm(language==='en'?english(message):message);
  window.RPUI={
    get language(){return language;},get theme(){return theme;},english,t:value=>language==='en'?english(value):String(value??''),
    parkValue(park,key){return language==='en'?(park?.[key+'En']||english(park?.[key])):String(park?.[key]??'');},
    displayPark(park){if(language!=='en')return park;const copy={...park};for(const key of ['name','district','description','hoursText','feeText'])copy[key]=this.parkValue(park,key);return copy;},
    bind(element,render){element.dataset.localizedContent='';bound.set(element,render);translateElement(element);return element;},
    registerParks(){translate();},
    refresh:translate,
  };
  function boot() {
    let toolbar=document.querySelector('.rp-preferences');
    if(!toolbar){toolbar=document.createElement('nav');toolbar.className='rp-preferences';const header=document.querySelector('header');if(header)header.append(toolbar);else(document.querySelector('main')||document.body).prepend(toolbar);}
    toolbar.setAttribute('aria-label','Language and appearance');
    langButton=toolbar.querySelector('#languageToggle')||document.createElement('button');themeButton=toolbar.querySelector('#themeToggle')||document.createElement('button');
    langButton.type=themeButton.type='button';langButton.id='languageToggle';themeButton.id='themeToggle';toolbar.append(langButton,themeButton);
    langButton.onclick=()=>{
      language=language==='en'?'ar':'en';write('rp-language',language);
      const url=new URL(location.href);url.searchParams.set('lang',language);history.replaceState(null,'',url);
      apply();translate();window.dispatchEvent(new Event('rplanguagechange'));
    };
    themeButton.onclick=()=>{theme=theme==='dark'?'light':'dark';write('rp-theme',theme);apply();window.dispatchEvent(new Event('rpthemechange'));};
    apply();translate();
    new MutationObserver(records=>{
      const roots=new Set();
      for(const record of records){if(record.type==='characterData')roots.add(record.target);else if(record.type==='attributes')roots.add(record.target);else for(const node of record.addedNodes)roots.add(node);}
      for(const root of roots){if(!root.isConnected)continue;let parent=root.parentNode,nested=false;while(parent){if(roots.has(parent)){nested=true;break;}parent=parent.parentNode;}if(!nested)translate(root);}
    }).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','placeholder','aria-label','alt']});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
