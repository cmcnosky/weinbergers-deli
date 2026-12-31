'use strict';
(() => {
 const core=window.DeliContentCore;if(!core)return;
 const preview=new URLSearchParams(location.search).get('cms-preview')==='1';
 const root=String(window.WEINBERGERS_RUNTIME?.contentApiBaseUrl||window.WEINBERGERS_RUNTIME?.ownerApiBaseUrl||window.WEINBERGERS_RUNTIME?.apiBaseUrl||'').replace(/\/$/,'');
 const previewKey='wd-site-studio-preview-v1',cacheKey='wd-published-content-v1:'+root;
 let current=null,etag='',loading=false;
 const contactDefaults={name:'Weinberger’s Deli',phone:'(817) 670-5729',address:'601 S Main Street',city:'Grapevine, Texas 76051'};
 let previousContact={...contactDefaults};
 const clean=v=>String(v||'').replace(/[ \t]+/g,' ').trim();
 const base=document.baseURI||location.href;
 function url(value,media=false){const origin=value.startsWith('/api/site-assets/')&&root?new URL(root,location.href).origin:base;return media?core.mediaURL(value,origin):core.safeURL(value,origin);}
 const responsiveImages=new WeakMap();
 function setImage(el,field){
  let source=url(field.value,true);if(!source)return;
  if(el.hasAttribute('data-app-logo')&&['assets/weinbergers-logo-smooth.svg','assets/weinbergers-logo-original.png','assets/weinbergers-mark.png'].some(path=>source===new URL(path,base).href))source=new URL('assets/apps-logo-official-512.png',base).href;
  if(!responsiveImages.has(el)&&el.hasAttribute('srcset')){
   responsiveImages.set(el,{url:el.src,src:el.getAttribute('src'),srcset:el.getAttribute('srcset'),sizes:el.getAttribute('sizes')});
  }
  const original=responsiveImages.get(el);
  if(original&&source===original.url){
   if(el.getAttribute('src')!==original.src)el.setAttribute('src',original.src);
   if(el.getAttribute('srcset')!==original.srcset)el.setAttribute('srcset',original.srcset);
   if(original.sizes!==null&&el.getAttribute('sizes')!==original.sizes)el.setAttribute('sizes',original.sizes);
  }else if(el.getAttribute('src')!==field.value&&el.src!==source){
   el.removeAttribute('srcset');el.removeAttribute('sizes');el.src=source;
  }
  if(field.alt!=null)el.alt=field.alt;
 }
 function writeText(el,value){const wanted=clean(value);if(clean(el.textContent)===wanted||clean(el.innerText||'')===wanted)return;el.textContent=value;el.style.whiteSpace='pre-line';}
 function fields(section,element){
  const data=new Map(section.fields.map(f=>[f.id,f]));
  element.querySelectorAll(':scope > [data-cms-added-fields]').forEach(el=>el.remove());
  const bound=new Set();
  for(const el of [element,...element.querySelectorAll('[data-cms-field],[data-cms-text-nodes],[data-cms-image],[data-cms-link],[data-cms-placeholder]')]){
   for(const key of ['cmsField','cmsImage','cmsLink','cmsPlaceholder'])if(el.dataset[key])bound.add(el.dataset[key]);
   let f=data.get(el.dataset.cmsField);if(el.dataset.cmsField){el.toggleAttribute('data-cms-removed',!f);if(f){
    let copy=f.value;
    if(el.hasAttribute('data-short-bag-label') && copy==='YOUR ORDER')copy='Bag';
    if(f.id==='menu-menu-back-2' && copy==='← Back to the deli')copy='← Home';
    writeText(el,copy);
   }}
   if(el.dataset.cmsTextNodes){try{for(const[index,id]of JSON.parse(el.dataset.cmsTextNodes)){bound.add(id);f=data.get(id);const node=el.childNodes[index];if(node?.nodeType===3&&clean(node.textContent)!==clean(f?.value)){const before=node.textContent;node.textContent=f?( /^\s/.test(before)?' ':'')+f.value+(/\s$/.test(before)?' ':''):'';}}}catch{}}
   f=data.get(el.dataset.cmsImage);if(el.dataset.cmsImage&&el.tagName==='IMG'){el.toggleAttribute('data-cms-removed',!f);if(f)setImage(el,f);}
   f=data.get(el.dataset.cmsLink);if(el.dataset.cmsLink&&el.tagName==='A'){const value=f?url(f.value):'';if(value)el.href=el.dataset.phoneEntry&&value===new URL('mobile.html',base).href?new URL(el.dataset.phoneEntry,base).href:value;else el.removeAttribute('href');}
   f=data.get(el.dataset.cmsPlaceholder);if(el.dataset.cmsPlaceholder){
    let hint=f?.value||'';
    if(el.id==='search' && hint==='Search a sandwich or ingredient')hint='Search menu';
    if(el.id==='include-ingredients' && hint==='e.g. pastrami, Swiss')hint='e.g. turkey';
    el.setAttribute('placeholder',hint);
   }
  }
  const added=section.fields.filter(f=>!bound.has(f.id));if(added.length){const block=genericSection({id:section.id+'-extras',title:'',fields:added});block.removeAttribute('data-cms-section');block.removeAttribute('data-cms-generated');block.setAttribute('data-cms-added-fields','true');block.querySelector('h2')?.remove();element.append(block);}
 }
 function genericSection(section){
  const el=document.createElement('section');el.className='cms-custom-section guest-section';el.dataset.cmsSection=section.id;el.dataset.cmsGenerated='true';
  const heading=document.createElement('h2');heading.textContent=section.title;el.append(heading);
  for(const field of section.fields){let node;if(field.type==='image'){node=document.createElement('img');node.loading='lazy';node.dataset.cmsImage=field.id;setImage(node,field);}else if(field.type==='link'){node=document.createElement('a');node.className='guest-text-link';node.dataset.cmsLink=field.id;node.textContent=field.label;const target=url(field.value);if(target)node.href=target;}else if(field.type==='video'){node=document.createElement('a');node.dataset.cmsLink=field.id;node.className='guest-text-link';node.textContent=field.label;const target=url(field.value);if(target)node.href=target;node.target='_blank';node.rel='noopener';}else{node=document.createElement(field.type==='multiline'?'p':'h3');node.textContent=field.value;node.dataset.cmsField=field.id;}el.append(node);}return el;
 }
 function contact(site){
  document.querySelectorAll('[data-cms-site="logo"]').forEach(el=>setImage(el,{value:site.logo,alt:site.name}));
  document.querySelectorAll('[data-cms-site="phone"]').forEach(el=>{const digits=String(site.phone||'').replace(/[^\d+]/g,'');if(!digits)return;el.href='tel:'+(/^\d{10}$/.test(digits)?'+1':'')+digits;const old=el.textContent;el.textContent=old.split(previousContact.phone).join(site.phone).replace(/\(?817\)?[ -]?670[ -]?5729/g,site.phone);});
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;
  while((node=walk.nextNode())){if(node.parentElement?.closest('script,style,textarea,input,[data-cms-generated]'))continue;let v=node.textContent;for(const key of ['address','city','name']){for(const from of new Set([previousContact[key],contactDefaults[key]])){if(!from)continue;v=v.split(from).join(site[key]||contactDefaults[key]);v=v.split(from.toUpperCase()).join((site[key]||contactDefaults[key]).toUpperCase());}}if(v!==node.textContent)node.textContent=v;}
  const film=core.videoID(site.video_url);if(film){document.querySelectorAll('[data-deli-film]').forEach(el=>el.dataset.cmsVideoId=film);document.querySelectorAll('a[href*="youtube.com/watch"]').forEach(el=>el.href='https://www.youtube.com/watch?v='+film);document.querySelectorAll('.film-launch img').forEach(el=>{if(!el.dataset.cmsFilmOriginal)el.dataset.cmsFilmOriginal=el.getAttribute('src');el.src=film==='PW00HmRJZfg'?el.dataset.cmsFilmOriginal:'https://img.youtube.com/vi/'+film+'/hqdefault.jpg';});}
  previousContact={...contactDefaults,...site};
 }
 // A saved CMS revision can still carry the former default artwork.
 // Match only the previous defaults on their own routes. Custom images win.
 const previousCards={
  iphone:['weinbergers-iphone-ordering-mark-cuban-20261120-r3.png'],
  android:['weinbergers-gayles-reuben-corrected-20261120-r4.png'],
  website:['weinbergers-storefront-reuben-v60.jpg','weinbergers-main-street-reuben-v61.jpg']
 };
 const pageCard={image:document.querySelector('meta[property="og:image"]')?.content,
  image_alt:document.querySelector('meta[property="og:image:alt"]')?.content};
 function shareMetadata(page){
  const seo=page?.seo;
  const previous=previousCards[page?.id]||previousCards.website;
  if(pageCard.image && previous.some(name=>seo?.image==='https://cmcnosky.github.io/weinbergers-deli/assets/'+name)){
   return {...seo,...pageCard};
  }
  return seo;
 }
 function apply(content){
  if(!core.validate(content))return false;current=content;
  const style=document.documentElement.style;for(const[k,v]of Object.entries(core.themeVars(content.theme)))style.setProperty(k,v);
  document.documentElement.dataset.cmsStyled='true';
  const scale=Number(content.theme.font_scale);style.setProperty('--cms-font-scale',String(scale>=.8&&scale<=1.5?scale:1));
  const spacing=Number(content.theme.spacing);style.setProperty('--cms-spacing',String(spacing>=.75&&spacing<=2?spacing:1));
  const page=content.pages.find(p=>p.id===document.body.dataset.cmsPage);
  if(page){const seo=shareMetadata(content.pages.find(p=>p.id===document.body.dataset.platform)||page);document.title=seo?.title||document.title;for(const q of ['meta[name="description"]','meta[property="og:description"]','meta[name="twitter:description"]']){const m=document.querySelector(q);if(m&&seo)m.content=seo.description;}for(const q of ['meta[property="og:title"]','meta[name="twitter:title"]']){const m=document.querySelector(q);if(m&&seo)m.content=seo.title;}
   if(seo?.image){const shareImage=url(seo.image,true);if(shareImage)for(const q of ['meta[property="og:image"]','meta[property="og:image:secure_url"]','meta[name="twitter:image"]']){const m=document.querySelector(q);if(m)m.content=shareImage;}for(const q of ['meta[property="og:image:alt"]','meta[name="twitter:image:alt"]']){const m=document.querySelector(q);if(m)m.content=seo.image_alt||'';}}
   const container=document.querySelector('[data-cms-container]');const existing=new Map([...document.querySelectorAll('[data-cms-section]')].map(el=>[el.dataset.cmsSection,el]));
   const ordered=[];
   for(const section of page.sections){let el=existing.get(section.id);if(el?.dataset.cmsGenerated){const replacement=genericSection(section);el.replaceWith(replacement);el=replacement;}if(!el&&container){el=genericSection(section);container.append(el);}if(!el)continue;el.toggleAttribute('data-cms-section-hidden',!section.visible);el.dataset.cmsLayout=section.layout;fields(section,el);if(el.parentElement===container)ordered.push(el);existing.delete(section.id);}
   // Reparenting an unchanged section restarts its iframe and loses in-progress
   // input. Only move sections when the requested order actually changed.
   if(container){const present=[...container.children].filter(el=>ordered.includes(el));if(ordered.some((el,index)=>present[index]!==el))for(const el of ordered)container.append(el);}
   // Removed editorial sections disappear; core order forms and menu functionality are retained in source.
   for(const el of existing.values())el.setAttribute('data-cms-section-hidden','');
  }
  const nav=document.querySelector('.wd-header nav, .guest-header nav');const moved=[];
  const navIDs=new Set(content.navigation.map(item=>item.id));
  document.querySelectorAll('[data-cms-nav]').forEach(el=>{if(!navIDs.has(el.dataset.cmsNav))el.hidden=true;});
  for(const item of content.navigation){if(!/^[a-z0-9-]+$/.test(item.id))continue;let el=document.querySelector('[data-cms-nav="'+item.id+'"]');if(!el&&nav&&!['saved','orders'].includes(item.id)){el=document.createElement('a');el.dataset.cmsNav=item.id;nav.append(el);}if(!el)continue;el.hidden=!item.visible;el.textContent=item.label;const target=url(item.url);if(target)el.href=target;if(el.parentElement===nav)moved.push(el);}
  // Re-appending a link drops keyboard focus from it, so only reorder when the order is actually wrong.
  if(nav){const last=nav.querySelector('.wd-usuals, .guest-order');const rest=[...nav.children].filter(el=>!moved.includes(el)&&el!==last);const wanted=[...rest,...moved,...(last&&last.parentElement===nav?[last]:[])];if(wanted.some((el,index)=>nav.children[index]!==el))for(const el of wanted)nav.append(el);}
  contact(content.site);window.dispatchEvent(new CustomEvent('weinbergers-content',{detail:content}));return true;
 }
 async function refresh(){if(loading||preview)return;loading=true;
  try{const endpoint=root?root+'/site-content':'site-content-defaults.json';const c=new AbortController(),timer=setTimeout(()=>c.abort(),8000);let response;try{response=await fetch(endpoint,{cache:'no-store',credentials:'omit',signal:c.signal,headers:etag?{'If-None-Match':etag.replace(/^W\//,'')}:{}});}finally{clearTimeout(timer);}if(response.status===304)return;if(!response.ok)throw Error('content');const payload=await response.json();const content=payload.content||payload;if(apply(content)){etag=response.headers.get('etag')||'';if(root)try{localStorage.setItem(cacheKey,JSON.stringify(content));}catch{}}}catch{/* Keep the approved HTML or the last published content while offline. */}finally{loading=false;}}
 window.DeliContent={get current(){return current;},refresh,applyPreview:content=>preview&&apply(content)};
 if(preview){try{apply(JSON.parse(sessionStorage.getItem(previewKey)||'null'));}catch{}window.addEventListener('message',event=>{if(event.origin!==location.origin||![window.parent,window.opener].includes(event.source)||event.data?.type!=='weinbergers-site-preview')return;apply(event.data.content);});if(window.parent!==window)window.parent.postMessage({type:'weinbergers-site-preview-ready'},location.origin);}
 else if(root){try{apply(JSON.parse(localStorage.getItem(cacheKey)||'null'));}catch{}refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)refresh();},60000);}
})();
