'use strict';
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), money=c=>'$'+(c/100).toFixed(2), read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},save=(k,v)=>{try{const encoded=JSON.stringify(v);localStorage.setItem(k,encoded);return localStorage.getItem(k)===encoded}catch{return false}};
const recoveryRetentionMs=90*24*60*60*1000,recoveryCutoff=()=>Date.now()-recoveryRetentionMs,recordTime=value=>{const time=new Date(value?.updated_at||value?.time||value?.created_at||0).valueOf();return Number.isFinite(time)?time:0};
function retainedHistory(entries){const seen=new Set();return (Array.isArray(entries)?entries:[]).filter(entry=>{if(!entry||typeof entry!=='object'||typeof entry.id!=='string'||seen.has(entry.id))return false;seen.add(entry.id);return true}).map(entry=>{if(recordTime(entry)>=recoveryCutoff())return entry;const {token,pickup_name,checkout_url,checkout_expires_at,cart_fingerprint,...retained}=entry;return retained}).slice(0,50)}
const storedFavorites=read('wd-platform-favorites',[]);
const menuPageSize=24;
let items=[],settings={accepting_orders:false,checkout_enabled:false,prep_minutes:20},category='All',query='',savedOnly=false,visibleItemLimit=menuPageSize,cart=read('wd-platform-bag',[]),favorites=new Set(Array.isArray(storedFavorites)?storedFavorites:[]),usuals=window.DeliUsuals?.load?.()||[],groupContext=read('wd-group-context-v1',null),history=read('wd-connected-orders-v1',[]),pending=read('wd-pending-checkout-v1',null),checkoutAttempt=read('wd-checkout-attempt-v1',null),quote=null,checkoutKey=null,selectedPickupAt=undefined,activeProduct=null,activeQuantity=1,editIndex=null,editUsualId=null,toastTimer,lastFocus,interactionOpener,interactionAt=0,trackedOrder=null,trackedOrderSignature='',statusRequestGeneration=0,statusInFlight=null,viewRequestGeneration=0,menuSignature='',removedLine=null,syncOrderingAlert=null;
if(!Array.isArray(cart))cart=[];history=retainedHistory(history);save('wd-connected-orders-v1',history);if(!pending||typeof pending!=='object'||recordTime(pending)<recoveryCutoff()){pending=null;save('wd-pending-checkout-v1',null)}if(!checkoutAttempt||typeof checkoutAttempt!=='object'||recordTime(checkoutAttempt)<recoveryCutoff()){checkoutAttempt=null;save('wd-checkout-attempt-v1',null)}
const menuAssetRoot=()=>window.WEINBERGERS_RUNTIME?.contentApiBaseUrl||window.WEINBERGERS_RUNTIME?.ownerApiBaseUrl||window.WEINBERGERS_RUNTIME?.apiBaseUrl||'';
function resolveMenuAsset(value){
 const image=String(value||'').trim();if(!image)return'';
 const root=menuAssetRoot();
 if(image.startsWith('/api/site-assets/')){if(!root)return'';try{return new URL(image,new URL(root,location.href).origin).href}catch{return''}}
 try{const url=new URL(image,location.href);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return'';return /^(?:\.\/)?assets\//.test(image)?image:url.href}catch{return''}
}
function sameOriginalMenuImage(value,original){
 if(!value||!original)return false;
 const cleanValue=String(value).replace(/^\.\//,''),cleanOriginal=String(original).replace(/^\.\//,'');if(cleanValue===cleanOriginal)return true;
 try{
  const candidate=new URL(value,location.href),known=new URL(original,location.href);
  if(known.hostname==='static-content.owner.com')return candidate.hostname===known.hostname&&candidate.pathname===known.pathname&&candidate.search===known.search;
  if(cleanOriginal.startsWith('assets/catalogue/')){
   const allowed=new Set([location.hostname,'cmcnosky.github.io']);
   try{if(menuAssetRoot())allowed.add(new URL(menuAssetRoot(),location.href).hostname)}catch{}
   return allowed.has(candidate.hostname)&&candidate.pathname.endsWith('/'+cleanOriginal);
  }
  return candidate.origin===known.origin&&candidate.pathname===known.pathname;
 }catch{return false}
}
function menuMedia(product){
 const direct=window.DELI_MEDIA?.[product?.image];if(direct)return direct;
 const known=window.DELI_MEDIA_BY_ITEM?.[product?.id];return known?.originals?.some(original=>sameOriginalMenuImage(product?.image,original))?known:null;
}
/* `sizes` describes the source pixels needed for the crop, not only the box width.
   Phone cards and comparison tiles are taller than they are wide, so their prior
   width-only values could make a Retina browser choose a 360px file and then
   enlarge its short edge. */
const menuImageSizes={card:'(max-width: 600px) 190px, (max-width: 850px) 170px, (max-width: 1100px) 180px, 218px',compare:'(max-width: 600px) 160px, (max-width: 1100px) 28vw, 320px',detail:'(max-width: 600px) calc(100vw - 32px), 660px'};
function menuImageMarkup(product,usage='card',alt='',eager=false){
 const media=menuMedia(product),sourceRecords=usage!=='detail'&&media?.cardSources?.length?media.cardSources:media?.sources||[],sources=sourceRecords.map(source=>({...source,src:resolveMenuAsset(source.src)})).filter(source=>source.src&&Number.isFinite(source.width)&&Number.isFinite(source.height)).sort((a,b)=>a.width-b.width),fallback=resolveMenuAsset(product?.image);if(!sources.length&&!fallback)return'';
 const chosen=usage==='card'?sources[0]:sources[sources.length-1],src=chosen?.src||fallback,srcset=sources.length>1?sources.map(source=>`${source.src} ${source.width}w`).join(', '):'',largest=sources[sources.length-1],kind=media?.kind||'owner-photo',classes=['menu-image',usage==='detail'?'detail-image':''].filter(Boolean).join(' '),usable=largest?{width:Math.min(largest.width,media?.optical?.width||largest.width),height:Math.min(largest.height,media?.optical?.height||largest.height)}:null,nativeSizing=largest?` data-menu-source-width="${largest.width}" data-menu-source-height="${largest.height}"${media?.optical?` data-menu-optical-width="${usable.width}" data-menu-optical-height="${usable.height}"`:''} style="--menu-safe-2x-width:${Math.floor(usable.width/2)}px;--menu-safe-2x-height:${Math.floor(usable.height/2)}px;--menu-safe-3x-width:${Math.floor(usable.width/3)}px;--menu-safe-3x-height:${Math.floor(usable.height/3)}px"`:'';
 const image=`<img class="${classes}" data-menu-media="${esc(product?.id||'owner-photo')}" data-menu-kind="${esc(kind)}" src="${esc(src)}"${srcset?` srcset="${esc(srcset)}" sizes="${esc(menuImageSizes[usage]||menuImageSizes.card)}"`:''} alt="${esc(alt)}" ${usage==='card'&&!eager?'loading="lazy"':'loading="eager"'} decoding="async"${usage==='detail'?' fetchpriority="high"':''}${largest?` width="${largest.width}" height="${largest.height}"`:''}${nativeSizing}>`;
 return usage==='card'?`<span class="menu-photo-frame" aria-hidden="true">${image}</span>`:image;
}
function productDetailMedia(product){
 const image=menuImageMarkup(product,'detail',product.name);if(!image)return'';const media=menuMedia(product),original=resolveMenuAsset(media?.editorialOriginal);
 return `<div class="detail-visual"><figure class="detail-media">${image}</figure>${original?`<div class="detail-media-tools"><a href="${esc(original)}" target="_blank" rel="noopener">View the original feature at full size</a></div>`:''}</div>`;
}
const officialOrderURL='https://weinbergersdeli.com/menu';
// Checkout on this site exists only when the ordering service says so; otherwise orders are placed with the deli.
const confirmWhen=()=>Deli.checkoutAvailable?'before checkout':'when you order';
const discoveryParams=new URLSearchParams(location.search),initialState=DeliDiscovery.readURLState(location.search),checkoutReturnRequested=['checkout','payment','session_id'].some(key=>discoveryParams.has(key)),specificOrderRequested=discoveryParams.has('order'),requestedOrderValue=discoveryParams.get('order')||'',requestedOrderID=/^WD-[0-9A-F]{20}$/.test(requestedOrderValue)?requestedOrderValue:'';
if(specificOrderRequested){discoveryParams.delete('order');const remaining=discoveryParams.toString();window.history.replaceState(null,'',location.pathname+(remaining?'?'+remaining:'')+location.hash)}
let discoveryFilters={include:initialState.include,exclude:initialState.exclude,max:initialState.max},sortMode=initialState.sort,compared=(discoveryParams.has('compare')?initialState.compare:read('wd-comparison',[])),urlItem=initialState.item;
query=initialState.q;category=initialState.category;savedOnly=initialState.saved;
let initialComparison=discoveryParams.has('compare'),initialItem=urlItem;
const item=id=>items.find(p=>p.id===id);const dialog=$('#dialog');if(new URLSearchParams(location.search).has('embedded'))document.body.classList.add('embedded');
document.addEventListener('pointerdown',event=>{const control=event.target.closest?.('button,a[href],summary');if(!dialog.open&&control){interactionOpener=control;interactionAt=Date.now()}},true);
const loadingFallbackTimer=setTimeout(()=>{const products=$('#products'),fallback=products?.querySelector('.menu-fallback');if(products?.getAttribute('aria-busy')==='true'&&fallback)fallback.hidden=false},5000);
const menuTools=$('.menu-tools'),filterPanel=$('#filter-panel'),finderPanel=$('#sandwich-finder'),featuredPanel=$('.embedded-featured'),narrowMenuTools=matchMedia('(max-width: 600px)');
function syncFeaturedDisclosure(resetForViewport=false){if(!featuredPanel)return;const linked=location.hash==='#featured-sandwiches';if(!narrowMenuTools.matches||linked)featuredPanel.open=true;else if(resetForViewport)featuredPanel.open=false}
function syncMenuToolsDisclosure(resetForViewport=false){
 const active=Boolean(discoveryFilters.include||discoveryFilters.exclude||discoveryFilters.max),finderTarget=location.hash==='#sandwich-finder';
 if(!menuTools)return;
 if((!narrowMenuTools.matches&&!document.body.classList.contains('ordering-app'))||active||finderTarget)menuTools.open=true;
 else if(resetForViewport)menuTools.open=false;
 if(active&&filterPanel)filterPanel.open=true;
 if(finderTarget&&finderPanel)finderPanel.open=true;
}
syncFeaturedDisclosure(true);
syncMenuToolsDisclosure(true);
// From here the open/closed state is this script's; the stylesheet stops standing in for it (see site.css, "Before the scripts run").
menuTools?.setAttribute('data-ready','');
narrowMenuTools.addEventListener?.('change',()=>{syncFeaturedDisclosure(true);syncMenuToolsDisclosure(true)});
window.addEventListener('hashchange',()=>{syncFeaturedDisclosure(false);syncMenuToolsDisclosure(false)});
let searchMetricTimer,lastSearchMetric='',lastNoResultsState='';
function discoveryEvent(event){if(!Deli.connected)return;Deli.request('/events/discovery','POST',{event}).catch(()=>{})}
function queueSearchEvent(){clearTimeout(searchMetricTimer);const committed=query.trim();if(committed.length<2)return;searchMetricTimer=setTimeout(()=>{if(committed===query.trim()&&committed!==lastSearchMetric){lastSearchMetric=committed;discoveryEvent('search')}},700)}
function toast(s){const notice=$('#toast');notice.hidden=false;notice.textContent=s;notice.classList.add('visible');const feedback=$('#dialog-feedback');if(dialog.open&&feedback){feedback.textContent=s;feedback.hidden=false}clearTimeout(toastTimer);toastTimer=setTimeout(()=>notice.classList.remove('visible'),3500)}
function removalToast(name){
 const notice=$('#toast'),feedback=$('#dialog-feedback'),inDialog=dialog.open&&feedback;
 notice.classList.remove('visible');const host=inDialog?feedback:notice;host.textContent=`Removed ${name}. `;
 const undo=document.createElement('button');undo.type='button';undo.className='toast-action';undo.dataset.action='undo-remove';undo.textContent='Undo';host.append(undo);host.hidden=false;if(!inDialog)notice.classList.add('visible');
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>{removedLine=null;if(host.isConnected){if(host===notice){notice.classList.remove('visible');notice.querySelector('.toast-action')?.remove()}else host.hidden=true}},6000);
}
function replaceDialog(html){const active=document.activeElement,activeId=active?.id,focusKeys=['action','qty','delta','edit','remove','compare','reorder','status'].filter(key=>active?.dataset?.[key]!==undefined),focusValues=Object.fromEntries(focusKeys.map(key=>[key,active.dataset[key]]));$('#dialog-content').innerHTML=html;const feedback=document.createElement('p');feedback.id='dialog-feedback';feedback.className='info-line';feedback.setAttribute('role','alert');feedback.hidden=true;const modalHead=dialog.querySelector('.modal-head');modalHead?.insertAdjacentElement('afterend',feedback);const target=[...dialog.querySelectorAll('button,input,select,textarea,a[href]')].find(node=>activeId?node.id===activeId:focusKeys.length&&focusKeys.every(key=>node.dataset?.[key]===focusValues[key]))||dialog.querySelector('[data-action="close"],button,input');target?.focus({preventScroll:true})}
function selectBottomNav(view=savedOnly?'saved':'menu'){document.querySelectorAll('.bottom-nav button').forEach(button=>{const selected=button.dataset.view===view;button.classList.toggle('selected',selected);if(button.dataset.view){if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')}})}
function restoreDialogFocus(target){if(!target?.isConnected)return;const attempt=()=>{const active=document.activeElement,stale=!active||active===document.body||active===document.documentElement||!active.isConnected||active.closest?.('dialog:not([open])');if(!dialog.open&&target.isConnected&&stale)target.focus({preventScroll:true})};attempt();requestAnimationFrame(attempt);setTimeout(attempt,50)}
function leaveProductURL(){
 urlItem='';
 // An in-app item has a menu entry immediately behind it. Return to that
 // entry so that reopening sandwiches doesn't build duplicate menu pages.
 if(document.body.classList.contains('ordering-app')&&window.history.state?.deliProduct){
  window.history.back();
 }else{
  syncDiscoveryURL('replace');
 }
}
function open(html,view){viewRequestGeneration++;if(view!=='product'&&urlItem)leaveProductURL();if(view!=='status'&&trackedOrder){statusRequestGeneration++;trackedOrder=null;trackedOrderSignature=''}const wasOpen=dialog.open,sameView=wasOpen&&dialog.dataset.view===view;if(!wasOpen){lastFocus=Date.now()-interactionAt<1500&&interactionOpener?.isConnected?interactionOpener:document.activeElement;interactionOpener=null}replaceDialog(html);dialog.dataset.view=view;if(!wasOpen){dialog.showModal();dialog.querySelector('button,input')?.focus({preventScroll:true})}if(!sameView)dialog.scrollTop=0;reserveSheetBars();if(removedLine)removalToast(removedLine.name)}function close(fromHistory=false){const wasOpen=dialog.open,returnFocus=wasOpen?lastFocus:null,closesSharedItem=dialog.dataset?.view==='product'&&urlItem,rehomeUndo=removedLine;viewRequestGeneration++;statusRequestGeneration++;if(wasOpen)dialog.close();trackedOrder=null;trackedOrderSignature='';if(closesSharedItem&&!fromHistory)leaveProductURL();if(rehomeUndo)removalToast(rehomeUndo.name);selectBottomNav();restoreDialogFocus(returnFocus)}
// The sheet keeps its scroll position while it is closed, so open() starts a different sheet at the top. Its title and
// add bars are pinned: this keeps a control reached by keyboard from stopping underneath them.
function reserveSheetBars(){
 const bar=selector=>{const height=dialog.querySelector(selector)?.offsetHeight;return height?`${height+10}px`:'0px'};
 dialog.style.scrollPaddingBlock=`${bar('.modal-head')} ${bar('.modal-bottom')}`;
}
window.addEventListener('resize',()=>{if(dialog.open)reserveSheetBars()});
function cancelDialog(event){event.preventDefault();close()}
dialog.addEventListener('cancel',cancelDialog);
dialog.addEventListener('change',e=>{if(e.target.id==='help-choice')syncHelpItem();if(e.target.id==='accept-recipe-change')updateProductPrice()});
const head=title=>`<div class="modal-head"><h2 id="dialog-title">${title}</h2><button class="close" data-action="close" aria-label="Close dialog">×</button></div>`;
function goMenu(){close();$('#menu').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
function lineState(line){const p=item(line.menu_item_id);return p?Deli.selectionState(p,line.option_ids||[]):{pendingPrice:true,pendingAvailability:true,requiresConfirmation:true,unitCents:null,selected:[]}}
function unit(line){return lineState(line).unitCents}
// Items whose price moves with a size or other choice carry a "+" after the starting price, as on the deli's own menu.
function itemPriceLabel(p){if(p?.base_price_cents==null||p?.price_status==='unknown'||p?.requires_price_approval===true)return 'Price to confirm';const label=p?.price_label||money(p?.base_price_cents||0);return p?.variable_price&&!/\+\s*$/.test(label)?label+'+':label}
function optionPriceLabel(option){if(option.price_delta_cents==null||option.price_status==='unknown'||option.requires_price_approval===true)return'Price to confirm';if(option.availability_status==='needs_confirmation'||option.requires_availability_approval===true||option.requires_confirmation===true)return'Availability to confirm';if(option.price_delta_cents>0)return'+'+money(option.price_delta_cents);if(option.action==='omit')return'No price change';if(option.action==='preparation'||option.action==='substitute')return'No charge';return''}
function lineTotalLabel(line){const value=unit(line);return value==null?'Price to confirm':money(value*line.quantity)}
function confirmationReason(state){if(state.pendingPrice&&state.pendingAvailability)return'Price and availability to confirm';if(state.pendingPrice)return'Price to confirm';if(state.pendingAvailability)return'Availability to confirm';return''}
function bagSave(){selectedPickupAt=undefined;save('wd-platform-bag',cart);renderBag()}
function removeCartLine(index){
 if(!Number.isInteger(index)||!cart[index])return;const [line]=cart.splice(index,1),name=item(line.menu_item_id)?.name||'item';
 removedLine={line:structuredClone(line),index,name};bagSave();removalToast(name);
}
function undoCartRemoval(){
 if(!removedLine)return;const restored=removedLine;removedLine=null;cart.splice(Math.min(restored.index,cart.length),0,restored.line);bagSave();toast(`Restored ${restored.name}.`);
}
function captureMenuFocus(){
 const active=document.activeElement,scope=active?.closest?.('#products,#categories,#compare-tray');if(!scope)return null;
 const keys=['product','favorite','compare','category','action'],values={};for(const key of keys)if(active.dataset?.[key]!==undefined)values[key]=active.dataset[key];
 const primary=Object.keys(values)[0],peers=primary?[...scope.querySelectorAll('button')].filter(button=>button.dataset[primary]!==undefined):[];
 return primary?{scope:scope.id,values,primary,position:Math.max(0,peers.indexOf(active))}:null;
}
function restoreMenuFocus(state){
 if(!state)return;const scope=document.getElementById(state.scope);if(!scope)return;
 const buttons=[...scope.querySelectorAll('button')],exact=buttons.find(button=>Object.entries(state.values).every(([key,value])=>button.dataset[key]===value)),peers=buttons.filter(button=>button.dataset[state.primary]!==undefined),target=exact||peers[Math.min(state.position,peers.length-1)];
 target?.focus({preventScroll:true});
}
function resetVisibleItems(){visibleItemLimit=menuPageSize}
function showMoreItems(){
 const firstNewIndex=visibleItemLimit,moveFocus=document.activeElement?.dataset.action==='show-more';
 visibleItemLimit+=menuPageSize;renderMenu();
 if(moveFocus)document.querySelectorAll('#products .product')[firstNewIndex]?.querySelector('.product-main')?.focus({preventScroll:true});
}
function renderMenu(historyMode='replace'){
 const focusState=captureMenuFocus();
 const builder=item('custom-build-your-own'),shortcuts=document.querySelector('.quick-ingredients');
 const appBuilder=document.querySelector('.app-builder');
 if(appBuilder){appBuilder.hidden=!builder;appBuilder.disabled=!builder||builder.sold_out;}
 if(builder&&shortcuts&&!shortcuts.querySelector('[data-product="custom-build-your-own"]')){
  const label=shortcuts.querySelector(':scope > span'),markup='<button class="build-own-shortcut" data-product="custom-build-your-own">Build your own ↗</button>';
  if(label)label.insertAdjacentHTML('afterend',markup);else shortcuts.insertAdjacentHTML('afterbegin',markup);
  /* Start the phone rail at its actual first choice after insertion. */
  shortcuts.scrollLeft=0;requestAnimationFrame(()=>{shortcuts.scrollLeft=0});
 }
 const filtersList=['All','Popular',...new Set(items.map(p=>p.category))];
 const categoryMatches=(p,c)=>c==='All'||(c==='Popular'?p.popular:p.category===c);
 $('#categories').innerHTML=filtersList.map(c=>`<button class="chip ${category===c&&!savedOnly?'active':''}" data-category="${esc(c)}" aria-pressed="${category===c&&!savedOnly}">${c==='All'?'All items':c==='Popular'?'Popular':esc(c)}<span>${items.filter(p=>categoryMatches(p,c)).length}</span></button>`).join('');
 let visible=items.filter(p=>(!savedOnly||favorites.has(p.id))&&categoryMatches(p,category));
 if(query)visible=visible.filter(p=>DeliDiscovery.queryMatches(p,query));
 visible=DeliDiscovery.sort(visible.filter(p=>DeliDiscovery.matches(p,discoveryFilters)),sortMode,query);
 const menuPage=DeliDiscovery.page(visible,visibleItemLimit,menuPageSize),displayed=menuPage.items;
 const noResultsState=query&&visible.length===0?JSON.stringify([query,discoveryFilters,category,savedOnly]):'';
 if(noResultsState&&noResultsState!==lastNoResultsState){lastNoResultsState=noResultsState;discoveryEvent('search_no_results')}else if(!noResultsState)lastNoResultsState='';
 document.querySelectorAll('.desktop-nav button[data-view="menu"], .desktop-nav button[data-view="saved"]').forEach(button => {
  button.setAttribute('aria-pressed', String(button.dataset.view === (savedOnly ? 'saved' : 'menu')));
 });
 $('#section-title').textContent=savedOnly?'Saved items':document.body.classList.contains('counter-list')?'Counter menu':'The menu';
 $('#catalogue-count').textContent=savedOnly?'SAVED ON THIS DEVICE':`FULL CATALOG: ${items.length} ITEMS / ${new Set(items.map(p=>p.category)).size} CATEGORIES`;
 $('#category-label').textContent=category==='All'?'All items':category==='Popular'?'Popular':category;
 const shownLabel=menuPage.remaining?`${menuPage.shown} of ${visible.length}`:`${visible.length} ${visible.length===1?'item':'items'}`;
 $('#result-count').textContent=savedOnly?`${usuals.length} ${usuals.length===1?'usual':'usuals'} · ${shownLabel} saved`:`${shownLabel}`+(query?` · “${query}”`:` · ${category==='All'?'All items':category}`);
 $('#clear-search').hidden=!query;
 const active=[];
 if(discoveryFilters.include)active.push('Includes '+discoveryFilters.include);
 if(discoveryFilters.exclude)active.push('Excludes '+discoveryFilters.exclude);
 if(discoveryFilters.max)active.push('Starting price '+money(+discoveryFilters.max)+' or less');
 $('#active-filters').hidden=!active.length;
 $('#active-filters').innerHTML=active.map(t=>`<span>${esc(t)}</span>`).join('')+`<button data-action="clear-filters">Clear ×</button>`;
 $('#filter-summary').textContent=active.length?active.length+' active':'Narrow the menu +';
 document.querySelectorAll('[data-ingredient]').forEach(b=>b.setAttribute('aria-pressed',discoveryFilters.include===b.dataset.ingredient));
 const productsMarkup=visible.length?displayed.map((p,productIndex)=>`<article class="product ${p.sold_out?'sold-out':''} ${p.image?'':'text-product'} ${p.id==='custom-build-your-own'?'build-own-product':''}"><button class="product-main" data-product="${esc(p.id)}" aria-label="Customize ${esc(p.name)}, ${esc(itemPriceLabel(p))}${p.sold_out?', sold out':''}">${p.image?menuImageMarkup(p,'card','',productIndex<2):''}<div class="product-copy"><span class="product-index">${esc(p.category)}</span><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p>${p.sold_out||p.popular||p.id==='custom-build-your-own'?`<span class="tag">${p.sold_out?'Sold out':p.id==='custom-build-your-own'?'Every bread, meat, cheese & topping':'Popular'}</span>`:''}</div><span class="price">${esc(itemPriceLabel(p))}<b aria-hidden="true">Choose&nbsp;→</b></span></button><div class="product-tools"><button class="compare-toggle" data-compare="${esc(p.id)}" aria-pressed="${compared.includes(p.id)}" aria-label="${compared.includes(p.id)?'Remove from comparison':'Compare'} ${esc(p.name)}"><span aria-hidden="true">${compared.includes(p.id)?'✓':'+'}</span> ${compared.includes(p.id)?'Added to comparison':'Compare'}</button><button class="save-item" data-favorite="${esc(p.id)}" aria-pressed="${favorites.has(p.id)}" aria-label="${favorites.has(p.id)?'Unsave':'Save'} ${esc(p.name)}">${favorites.has(p.id)?'♥ Saved':'♡ Save'}</button></div></article>`).join(''):`<div class="empty-state"><h3>${savedOnly?'No saved menu items':'No matches'}</h3><p>${savedOnly?'Save a menu item with the heart, or save a complete order as one of My Usuals.':'Try a broader ingredient or a higher price limit.'}</p><button class="secondary" data-action="reset-menu">Show the full menu</button></div>`;
 const moreMarkup=menuPage.remaining?`<div class="menu-more"><p>Showing ${menuPage.shown} of ${visible.length} items</p><button class="primary" data-action="show-more">Show ${Math.min(menuPageSize,menuPage.remaining)} more</button></div>`:'';
 $('#products').innerHTML=(savedOnly?LunchTools.savedMarkup()+usualsMarkup():'')+productsMarkup+moreMarkup;
 $('#products').setAttribute('aria-busy','false');
 renderLunchShortcut();
 renderComparisonTray();
 syncDiscoveryURL(historyMode);
 restoreMenuFocus(focusState);
}

function optionNames(line){
 const options=(item(line.menu_item_id)?.option_groups||[]).flatMap(g=>g.options),counts=new Map();
 (line.option_ids||[]).forEach(id=>counts.set(id,(counts.get(id)||0)+1));
 return [...counts].map(([id,n])=>{const o=options.find(x=>x.id===id);return o?(n>1?n+' × ':'')+o.name:''}).filter(Boolean).join(', ');
}

function lineNeedsReview(line){const p=item(line.menu_item_id);if(!p||p.sold_out)return true;try{Deli.validateOptions(p,line.option_ids||[]);return false}catch{return true}}
function usualStatus(entry){return window.DeliUsuals?.revalidate?.(entry,items,Deli.validateOptions)||{ok:false,reason:'Saved sandwiches are unavailable.'}}
// The last saved, edited, or added recipe stays within reach on the unfiltered menu.
// Revalidate against the current menu before showing a price and again on add.
function renderLunchShortcut(){
 const heading=$('#search')?.closest('.section-heading');
 if(!heading)return;
 let row=$('#lunch-shortcut');
 if(!usuals.length||savedOnly||query||category!=='All'||Object.values(discoveryFilters).some(Boolean)||groupContext?.group_id||pending?.id||checkoutAttempt?.body){
  row?.remove();return;
 }
 const entry=usuals[0],line=entry.line,status=usualStatus(entry),product=status.product||item(line.menu_item_id);
 const inBag=status.ok&&cart.some(other=>other&&cartFingerprint([other])===cartFingerprint([line]));
 const recipe=[product?.name===entry.name?'':product?.name,optionNames(line),line.note].filter(Boolean).join(' · ');
 const price=status.ok?(confirmationReason(lineState(line))||lineTotalLabel(line)):'';
 const action=inBag?'data-action="bag"':status.ok?`data-usual-add="${esc(entry.id)}"`:'data-view="saved"';
 const label=inBag?'View bag':status.ok?'Add to bag':'Review';
 const html=`<div class="lunch-recipe">
  <div class="lunch-kicker"><span>My usual</span><button data-view="saved">My saved items</button></div>
  <strong>${line.quantity>1?line.quantity+' × ':''}${esc(entry.name)}</strong>
  ${status.ok?(recipe?`<span class="lunch-description">${esc(recipe)}</span>`:''):`<span class="lunch-problem">${esc(status.reason)}</span>`}
 </div>
 <button class="lunch-add" ${action}><span>${label}</span>${price&&!inBag?`<span>${esc(price)}</span>`:''}</button>`;
 if(!row){
  row=document.createElement('section');row.id='lunch-shortcut';row.setAttribute('aria-label','Your usual');
  heading.after(row);
 }
 if(row._lunchHTML===html)return;
 const focused=row.contains(document.activeElement)?document.activeElement:null;
 row.innerHTML=html;row._lunchHTML=html;
 if(focused)row.querySelector(focused.classList.contains('lunch-add')?'.lunch-add':'[data-view]')?.focus({preventScroll:true});
}
function saveRecipeMarkup(p){
 if(!window.DeliUsuals||p.sold_out)return '';
 return `<details class="keep-recipe"><summary>Save as my usual</summary>
 <label for="recipe-name">Name this sandwich</label>
 <input id="recipe-name" autocomplete="off" maxlength="50" value="${esc(p.name.slice(0,50))}">
 <p>Keep these choices, quantity, and instructions on this device. Your bag stays the same.</p>
 <p id="recipe-incomplete" hidden>Finish the required choices above to save this sandwich.</p>
 <button class="secondary full" data-action="save-recipe">Save to My Usuals</button>
 <span id="recipe-error" role="alert"></span></details>`;
}
function saveRecipe(line){
 const error=$('#recipe-error'),name=$('#recipe-name');
 if(!name||!error)return;
 try{
  if(usuals.length>=window.DeliUsuals.maximum)throw new Error('My Usuals is full. Delete one before saving another.');
  const entry=window.DeliUsuals.create({name:name.value,line});
  const existing=usuals.find(u=>u.name===entry.name&&cartFingerprint([u.line])===cartFingerprint([entry.line]));
  if(existing)entry.id=existing.id;
  if(!persistUsuals(window.DeliUsuals.upsert(usuals,entry)))throw new Error('Allow site storage to save sandwiches on this device.');
  close();toast('Saved to My Usuals. Your bag is unchanged.');
 }catch(e){error.textContent=e.message;name.focus()}
}

function usualsMarkup(){
 if(!usuals.length)return`<section class="usuals-panel"><div class="usuals-heading"><div><p class="eyebrow">EXACTLY HOW YOU ORDER IT</p><h3>MY USUALS</h3></div></div><p class="fine">Customize a sandwich and choose “Save as my usual” below your choices. The recipe, requests, and quantity stay together on this device.</p></section>`;
 return`<section class="usuals-panel"><div class="usuals-heading"><div><p class="eyebrow">EXACTLY HOW YOU ORDER IT</p><h3>MY USUALS</h3></div><span>${usuals.length}/${window.DeliUsuals.maximum}</span></div><div class="usuals-list">${usuals.map(entry=>{const status=usualStatus(entry),product=status.product||item(entry.line.menu_item_id),options=optionNames(entry.line);return`<article class="usual-card"><div><p class="eyebrow">${esc(product?.name||'Menu item')}</p><h4>${entry.line.quantity>1?entry.line.quantity+' × ':''}${esc(entry.name)}</h4><p>${esc(options||'As listed')}${entry.line.note?` · ${esc(entry.line.note)}`:''}</p><small>${status.ok?`The deli confirms price and availability ${confirmWhen()}.`:esc(status.reason)}</small></div><div class="usual-actions"><button class="secondary" data-usual-add="${esc(entry.id)}" ${status.ok?'':'disabled'}>Add to order</button><button class="text-link" data-usual-edit="${esc(entry.id)}" ${product?'':'disabled'}>Edit sandwich</button><button class="text-link" data-usual-rename="${esc(entry.id)}">Rename</button><button class="text-link" data-usual-delete="${esc(entry.id)}">Delete</button></div></article>`}).join('')}</div></section>`;
}
// Only copy the food list on an explicit tap. No payment or account data.
function lunchList(){
 if(!cart.length||cart.some(lineNeedsReview))return '';
 return ['Weinberger’s Deli · Lunch list',...(window.LunchTools?.target()?['Requested pickup · '+LunchTools.targetLabel()+' (unconfirmed)']:[]),...cart.map(line=>{
  const choices=optionNames(line);
  return [line.quantity+' × '+item(line.menu_item_id).name,choices,line.note?'Request · '+line.note:''].filter(Boolean).join('\n');
 })].join('\n\n');
}
async function copyLunch(button){
 const text=lunchList(),panel=button.closest('.copy-lunch');
 if(!text||!panel)return toast('Check your sandwich choices before copying your list.');
 const message=panel.querySelector('[role=status]'),manual=panel.querySelector('textarea');
 try{
  await navigator.clipboard.writeText(text);
  if(!button.isConnected)return;
  manual.hidden=true;message.textContent='Copied. Paste your list into a text or note.';
 }catch{
  if(!button.isConnected)return;
  manual.hidden=false;manual.value=text;message.textContent='Select and copy your lunch list below.';
  manual.focus();manual.select();
 }
}

function bagHTML(showHeading=true){
 const n=cart.reduce((s,l)=>s+l.quantity,0),states=cart.map(lineState),confirmationNeeded=states.some(state=>state.requiresConfirmation),pricePending=states.some(state=>state.pendingPrice),subtotal=pricePending?null:cart.reduce((s,l)=>s+(unit(l)||0)*l.quantity,0),unavailable=cart.some(lineNeedsReview);
 const hasPending=Boolean(pending?.id&&pending?.token),hasAttempt=Boolean(checkoutAttempt?.body),integrationReady=Deli.connected&&Deli.config.checkout_enabled===true,canCheckout=integrationReady&&settings.checkout_enabled===true&&settings.accepting_orders!==false&&settings.open_now!==false,paused=integrationReady&&!canCheckout;
 const externalCheckout=!integrationReady&&!hasPending&&!hasAttempt&&(document.body.classList.contains('ordering-app')||(!unavailable&&!confirmationNeeded));
 const action=hasPending?'pending-order':hasAttempt||integrationReady?'checkout':'official-order',label=hasPending?'Check pending order ↗':hasAttempt?'Continue secure checkout ↗':unavailable?'Review item choices':confirmationNeeded?'Confirmation needed before checkout':canCheckout?'Review your order ↗':paused?(settings.open_now===false?'Online pickup is closed':'Online ordering paused'):'Order through the current site ↗';
 const recoveryButton=hasPending?'<button class="primary full" data-action="pending-order">Check pending order ↗</button>':hasAttempt?'<button class="primary full" data-action="checkout">Continue secure checkout ↗</button>':'';
 return `<div class="bag-top">${showHeading?'<h2>Your order</h2>':''}<span>${n} ${n===1?'item':'items'}</span></div>${!n?`<div class="empty-bag"><span class="bag-art" aria-hidden="true">—</span><strong>${hasPending?'Order status pending':hasAttempt?'Checkout saved':'Your order is empty'}</strong><p>${hasPending?'Check payment and kitchen status before starting another order.':hasAttempt?'Continue the saved secure checkout request, or choose more items from the menu.':'Choose an item from the menu to get started.'}</p>${recoveryButton}</div>`:cart.map((l,i)=>{const state=lineState(l),reason=confirmationReason(state);return`<div class="cart-row"><div class="row-title"><span>${esc(item(l.menu_item_id)?.name||'Unavailable item')}${lineNeedsReview(l)?'<small> · Review choices</small>':reason?`<small class="confirmation-needed"> · ${esc(reason)}</small>`:''}</span><span>${lineTotalLabel(l)}</span></div>${optionNames(l)?`<p>${esc(optionNames(l))}</p>`:''}${l.note?`<p>${esc(l.note)}</p>`:''}<div class="cart-tools"><div class="quantity"><button data-qty="${i}" data-delta="-1" aria-label="Decrease ${esc(item(l.menu_item_id)?.name)} quantity">−</button><span>${l.quantity}</span><button data-qty="${i}" data-delta="1" ${l.quantity>=20?'disabled':''} aria-label="Increase ${esc(item(l.menu_item_id)?.name)} quantity">+</button></div><div class="cart-edit-actions">${item(l.menu_item_id)?`<button data-edit="${i}" aria-label="Edit ${esc(item(l.menu_item_id).name)}">Edit</button><button data-usual-save="${i}" aria-label="Save as usual: ${esc(item(l.menu_item_id).name)}">Save as usual</button>`:''}<button data-remove="${i}" aria-label="Remove ${esc(item(l.menu_item_id)?.name||'this item')}">Remove</button></div></div></div>`}).join('')+`<div class="money-row"><span>${pricePending?'Order total':'Menu subtotal'}</span><strong>${pricePending?'Price to confirm':money(subtotal)}</strong></div>${externalCheckout?`<p class="fine">Enter your items on the deli’s ordering site. ${unavailable?'Review any unavailable choices first.':'Copy your lunch list below to keep your changes handy.'}</p><a class="primary full" href="${officialOrderURL}" target="_blank" rel="noopener">Order on the deli’s site ↗</a>`:`<p class="fine">${hasPending?'Check the pending order before starting another checkout.':hasAttempt?'The saved secure checkout uses the total already shown.':unavailable?'An item or choice changed. Edit or remove the affected items before continuing.':confirmationNeeded?(integrationReady?'Your custom choices are saved. The deli must confirm availability and price before this order can be charged.':'Your custom choices are saved here. The deli confirms availability and price when you order: use the deli’s ordering site or ask at the counter.'):canCheckout?'Tax and the final total are confirmed by the order service.':'Your bag is saved here. Final availability and pricing are confirmed before you place it.'}</p>${confirmationNeeded&&!integrationReady&&!unavailable&&!hasAttempt&&!hasPending?`<a class="primary full" href="${officialOrderURL}" target="_blank" rel="noopener">Order on the deli’s site ↗</a>`:`<button class="primary full" data-action="${action}" ${(unavailable||confirmationNeeded||paused)&&!hasAttempt&&!hasPending?'disabled':''}>${label}</button>`}`}`}${LunchTools.bagActions(n)}${n&&!unavailable?'<div class="copy-lunch"><button class="text-link" data-action="copy-lunch">Copy lunch list</button><p role="status"></p><textarea aria-label="Lunch list" readonly hidden></textarea></div>':''}<div class="bag-meta">Pickup · 601 S Main Street</div>`;
}
function renderBag(){renderLunchShortcut();const before=cart.length;cart=cart.filter(l=>l&&typeof l==='object'&&typeof l.menu_item_id==='string'&&Number.isInteger(l.quantity)&&l.quantity>0&&l.quantity<=20&&Array.isArray(l.option_ids||[]));if(cart.length!==before)save('wd-platform-bag',cart);globalThis.LunchTools?.updateBar?.();const bagPanel=$('#bag-panel'),held=bagPanel.contains(document.activeElement)?document.activeElement:null,heldKey=held&&['qty','remove','edit','usualSave'].find(key=>held.dataset[key]!==undefined),heldAt=heldKey?{attr:heldKey==='usualSave'?'usual-save':heldKey,index:Number(held.dataset[heldKey]),delta:held.dataset.delta}:null;
 bagPanel.innerHTML=bagHTML();syncOrderingAlert?.();
 // Redrawing the panel removes the button that was pressed; focus goes back to the same control, or to its nearest neighbour.
 if(heldAt){const find=index=>bagPanel.querySelector(`[data-${heldAt.attr}="${index}"]`+(heldAt.delta?`[data-delta="${heldAt.delta}"]`:''));const next=find(heldAt.index)||find(heldAt.index-1)||bagPanel.querySelector('a[href],button:not([disabled])');if(next)next.focus({preventScroll:true});else{bagPanel.tabIndex=-1;bagPanel.focus({preventScroll:true})}}const n=cart.reduce((s,l)=>s+l.quantity,0),pricePending=cart.some(line=>lineState(line).pendingPrice),subtotal=pricePending?null:cart.reduce((s,l)=>s+(unit(l)||0)*l.quantity,0);$('#bag-count').textContent=n;$('#bag-button').setAttribute('aria-label','Open bag, '+n+(n===1?' item':' items'));$('#mobile-bag').hidden=!n;$('#mobile-bag span').textContent=n+(n===1?' item · ':' items · ')+(pricePending?'Price to confirm':money(subtotal));if(dialog.open&&dialog.dataset.view==='bag'){replaceDialog(`<div class="modal-pad">${head('Your order')}${bagHTML(false)}</div>`);if(removedLine)removalToast(removedLine.name)}}
function openBag(){if(cart.length)discoveryEvent('bag_review');open(`<div class="modal-pad">${head('Your order')}${bagHTML(false)}</div>`,'bag')}

function requirementLabel(group){
 const min=group.selection_min||0,max=group.selection_max;
 if(min&&max===min)return'Required · choose '+(max===1?'one':max);
 if(min)return'Required · at least '+min;
 if(max===1)return'Optional · choose one';
 if(max!=null)return'Optional · up to '+max;
 return'Optional · choose any';
}

function choiceMarkup(group,option,count,controlId,included=false){
 const price=included?'Included':optionPriceLabel(option),disabled=option.ui_selectable===false?'disabled':'',status=option.ui_selectable===false?'Unavailable':price;
 if(group.display_type==='quantity-select')return`<div class="option-quantity-row customization-choice" data-option-search="${esc(option.name.toLowerCase())}"><label for="${controlId}">${esc(option.name)} <small>${esc(status||'Included')}</small></label><input class="modifier-count" id="${controlId}" data-option="${esc(option.id)}" aria-label="${esc(option.name)} quantity" type="number" inputmode="numeric" min="0" max="${Number.isInteger(option.selection_max)?option.selection_max:99}" value="${count}" ${disabled}></div>`;
 const type=group.selection_min>0&&(group.display_type==='single-select'||group.selection_max===1)?'radio':'checkbox';
 return`<label class="option-label customization-choice" data-option-search="${esc(option.name.toLowerCase())}"><input class="option-choice" ${included?'data-included':''} id="${controlId}" type="${type}" name="${esc(group.id)}" value="${esc(option.id)}" ${count?'checked':''} ${disabled}><span>${esc(group.kind==='bread'?option.name.replace(/^Bread:\s*/i,''):option.name)}</span><small class="${option.ui_selectable!==false&&/confirm$/i.test(price)?'price-pending':''}">${esc(status)}</small></label>`;
}

// Only an optional, unresolved substitution for the recipe's own bread is a no-op.
// Never infer the price of an upgrade or override a priced or unavailable option.
function houseBread(product){
 const group=product?.option_groups?.find(g=>g.kind==='bread'&&!g.selection_min);
 if(!group||product.sold_out)return;
 const names=(product.description_ingredient_ids||[]),text=' '+DeliDiscovery.normalize(product.description||'')+' ';
 const breads=group.options.filter(o=>names.includes(o.ingredient_id));
 const exact=breads.length?breads:group.options.filter(o=>text.includes(' '+o.ingredient_id?.replaceAll('-',' ')+' '));
 const option=exact.length===1&&exact[0];
 if(option&&option.action==='substitute'&&!option.sold_out&&option.ui_selectable!==false&&option.price_delta_cents==null&&option.price_status==='unknown')return option;
}
function standardLine(line){
 if(!line||!Array.isArray(line.option_ids))return line;
 const bread=houseBread(item(line.menu_item_id));
 return bread&&line.option_ids.includes(bread.id)?{...line,option_ids:line.option_ids.filter(id=>id!==bread.id)}:line;
}
function groupMarkup(group,selected,index){
 const standard=group.kind==='bread'?houseBread(activeProduct):null;
 const options=[...(group.options||[])].sort((a,b)=>Number(b===standard)-Number(a===standard));
 const count=selected.filter(id=>options.some(option=>option.id===id)).length;
 const commonPrice=options.length>=4&&options.every(o=>o===standard||o.ui_selectable===false||optionPriceLabel(o)==='Price to confirm')&&options.some(o=>o!==standard&&o.ui_selectable!==false);
 const priceNotice=commonPrice?`<p class="choice-pricing">${standard?'The deli confirms the price of bread changes.':'The deli confirms prices for these choices.'}</p>`:'';
 const choices=options.map((option,i)=>choiceMarkup(group,option,option===standard?!count:selected.filter(id=>id===option.id).length,`option-${index}-${i}`,option===standard)).join('');
 const title=({bread:'Bread',toasting:'Toasting',omit:'Leave it off'})[group.kind]||group.name;
 const label=standard?standard.name.replace(/^Bread:\s*/i,''):requirementLabel(group);
 const open=group.selection_min&&!count?'open':'';
 return `<details class="option-group ${group.customization?'customization-group':'menu-group'}" data-group="${esc(group.id)}" data-kind="${esc(group.kind||'menu')}" ${open}><summary><span>${esc(title)}<small>${esc(label)}</small></span><strong data-group-count>${count?count+' selected':group.options.length===1?'1 choice':group.options.length+' choices'}</strong></summary><div class="customization-options${commonPrice?' shared-pricing':''}">${priceNotice}${choices}</div></details>`;
}
function openProduct(id,index=null,historyMode='push',usualId=null,sharedLine=null){
 const p=item(id);if(!p)return;activeProduct=p;editIndex=index;editUsualId=usualId;if(index===null&&!usualId){urlItem=id;if(historyMode!=='none')syncDiscoveryURL(historyMode)}
 const existing=sharedLine|| (usualId?usuals.find(entry=>entry.id===usualId)?.line:index===null?null:cart[index]);activeQuantity=existing?.quantity||1;
 const selected=existing?.option_ids||(p.option_groups||[]).flatMap(group=>group.preselected_option_ids||[]),hasCustomization=(p.option_groups||[]).some(group=>group.customization);
 const validIDs=new Set((p.option_groups||[]).flatMap(g=>g.options.map(o=>o.id)));
 const missingChoices=existing&&selected.some(choice=>!validIDs.has(choice));
 const warning=missingChoices?`<label class="recipe-change"><input id="accept-recipe-change" type="checkbox"> A saved option is no longer on the menu. I’ve reviewed the remaining choices and want to save this version.</label>`:'';
 const priority=g=>g.selection_min?0:({bread:1,toasting:2,omit:3})[g.kind]||4;
 const groups=[...(p.option_groups||[])].sort((a,b)=>priority(a)-priority(b)).map((group,groupIndex)=>groupMarkup(group,selected,groupIndex)).join('');
 const controls=hasCustomization?`<section class="customization-control"><div><h3>Make it yours</h3><button class="text-link" data-action="clear-customization">Reset choices</button></div><label><input id="customization-search" aria-label="Search all choices" type="search" autocomplete="off" placeholder="Find bread, cheese, toppings…"></label><p id="customization-search-status" class="fine" aria-live="polite"></p></section>`:'';
 open(`${p.image?productDetailMedia(p):''}<div class="modal-pad">${head(esc(p.name))}<div class="detail-meta"><span>${esc(p.category)}</span><strong>${esc(itemPriceLabel(p))}</strong></div><p class="detail-copy">${esc(p.description)}</p>${index===null&&!usualId?`<div class="product-share">${window.DeliUsuals&&!p.sold_out?'<button class="text-link" data-action="jump-recipe">Save as my usual</button>':''}<button class="text-link" data-action="share-item">Share recipe ↗</button><div id="item-share" class="comparison-share" hidden><label for="item-url">Link to ${esc(p.name)}</label><input id="item-url" type="url" readonly value="${esc(publicItemURL(activeProduct.id))}"><p>Select and copy this link.</p><small>Includes choices and quantity. Leaves out special requests.</small></div></div>`:''}${sharedLine?'<p class="info-line">Shared recipe · Check the choices and current price before adding.</p>':''}${LunchTools.stock(p)}${controls}${groups}<section class="special-request"><label class="field" for="special-note">Special request <span class="fine">Optional</span></label><textarea id="special-note" maxlength="180" placeholder="For example, sauce on the side">${esc(existing?.note||'')}</textarea><p class="fine allergy-note">Removing an ingredient does not make an item allergen-free. For allergies, speak with the deli before ordering.</p></section>${warning}<div class="selection-review"><strong>Your choices</strong><p id="selection-summary"></p><p id="selection-confirmation" class="selection-confirmation" hidden></p></div>${index===null&&!usualId?saveRecipeMarkup(p):''}</div><div class="modal-bottom"><div class="quantity" role="group" aria-label="Quantity"><button data-action="minus" aria-label="Decrease quantity">−</button><span id="item-quantity" aria-live="polite" aria-atomic="true">${activeQuantity}</span><button data-action="plus" aria-label="Increase quantity">+</button></div><button class="primary" data-action="add" ${p.sold_out?'disabled':''}><span id="item-submit-label">${p.sold_out?'Sold out':usualId?'Save usual':index===null?'Add to order':'Save changes'}</span> <span id="item-total"></span></button></div>`,'product');updateProductPrice();
}

function updateProductPrice(){
 if(!activeProduct||dialog.dataset.view!=='product')return;
 const ids=selectedOptionIDs();
 const shared=$('#item-share');if(shared)shared.hidden=true;
 const state=Deli.selectionState(activeProduct,ids);
 $('#item-quantity').textContent=activeQuantity;
 $('#item-total').textContent=state.pendingPrice?'Price to confirm':money(state.unitCents*activeQuantity);
 const missing=(activeProduct.option_groups||[]).filter(g=>ids.filter(id=>g.options.some(o=>o.id===id)).length<(g.selection_min||0));
 const chosenNames=state.selected.map(option=>option.name),chosen=chosenNames.slice(0,12).join(', ')+(chosenNames.length>12?` and ${chosenNames.length-12} more`:''),confirmation=$('#selection-confirmation');
 $('#selection-summary').textContent=(chosen||(!missing.length?'As listed on the menu.':''))+(missing.length?' Still needed: '+missing.map(g=>g.name).join(', ')+'.':'');
 if(confirmation){confirmation.hidden=!state.requiresConfirmation;confirmation.textContent=state.expandedSelectionPending?`This combination uses more choices than the current published limit. You can save it now; the deli must confirm availability and the total ${confirmWhen()}.`:state.requiresConfirmation?confirmationReason(state)+`. You can save these choices now; the deli must confirm them ${confirmWhen()}.`:''}
 let validationError='';try{Deli.validateOptions(activeProduct,ids)}catch(error){validationError=error.message}
 if(validationError&&!missing.length){$('#selection-summary').textContent+=(chosen?' ':'')+validationError;}
 const submit=dialog.querySelector('[data-action="add"]');
 const missingReview=$('#accept-recipe-change')&&!$('#accept-recipe-change').checked;
 submit.disabled=activeProduct.sold_out||missing.length>0||Boolean(validationError)||Boolean(missingReview);
 const saveButton=dialog.querySelector('[data-action="save-recipe"]');
 if(saveButton){saveButton.disabled=submit.disabled;$('#recipe-incomplete').hidden=!submit.disabled}
 $('#item-submit-label').textContent=activeProduct.sold_out?'Sold out':missingReview?'Review changes':missing.length?(/^choose\b/i.test(missing[0].name)?missing[0].name:'Choose '+missing[0].name):validationError?'Review required choices':editUsualId?'Save usual':editIndex===null?'Add to order':'Save changes';
 for(const g of activeProduct.option_groups||[]){
  const count=ids.filter(id=>g.options.some(o=>o.id===id)).length;
  if(g.selection_max>1)dialog.querySelectorAll(`[data-group="${CSS.escape(g.id)}"] .option-choice`).forEach(input=>{const option=g.options.find(value=>value.id===input.value);input.disabled=option?.ui_selectable===false||(!input.checked&&count>=g.selection_max)});
  const counter=dialog.querySelector(`[data-group="${CSS.escape(g.id)}"] [data-group-count]`);
  if(counter){
   const included=counter.closest('details').querySelector('[data-included]');
   const alternate=state.selected.find(o=>o.action==='substitute'&&o.ingredient_kind==='bread');
   if(included)included.checked=!count&&!alternate;
   const single=count===1?g.options.find(o=>ids.includes(o.id)):null;
   const short=single&&['bread','toasting'].includes(g.kind)?single.name.replace(/^Bread:\s*/i,''):'';
   counter.textContent=short||(included&&alternate?alternate.name:'')|| (count?count+' selected':included?'As listed':g.selection_min?'Required':g.options.length===1?'1 choice':g.options.length+' choices');
   counter.toggleAttribute('data-selected',!!count);
  }
 }

 dialog.querySelector('[data-action="minus"]').disabled=activeQuantity===1;
 dialog.querySelector('[data-action="plus"]').disabled=activeQuantity===20;
}

function addProduct(keepOnly=false){
 if($('#accept-recipe-change')&&!$('#accept-recipe-change').checked)return $('#accept-recipe-change').focus();
 if(item(activeProduct.id)!==activeProduct){
  const latest=item(activeProduct.id);
  if(!latest||latest.sold_out)return toast('This item is no longer available.');
  if(JSON.stringify(activeProduct)!==JSON.stringify(latest))return toast('This menu item changed. Reopen it to check the latest options and price.');
 }
 const ids=selectedOptionIDs();
 try{Deli.validateOptions(activeProduct,ids)}catch(error){toast(error.message);return}
 for(const g of activeProduct.option_groups||[]){
  const n=ids.filter(id=>g.options.some(o=>o.id===id)).length;
  if(n<(g.selection_min||0)||(g.selection_max!==null&&g.selection_max!==undefined&&n>g.selection_max)){
   toast('Please review '+g.name.toLowerCase()+'.');dialog.querySelector(`[data-group="${CSS.escape(g.id)}"] input`)?.focus();return;
  }
  for(const o of g.options){const count=ids.filter(id=>id===o.id).length;if(o.selection_max!=null&&count>o.selection_max){toast('Please review '+o.name.toLowerCase()+' quantity.');return}}
 }
 const line={menu_item_id:activeProduct.id,quantity:activeQuantity,option_ids:ids,note:$('#special-note').value.trim()};
 if(keepOnly)return saveRecipe(line);
 if(editUsualId){const entry=usuals.find(value=>value.id===editUsualId);if(!entry)return toast('This usual is no longer saved. Close this window and try again.');const next=window.DeliUsuals.upsert(usuals,{...entry,line,updated_at:new Date().toISOString()});if(persistUsuals(next,'Saved sandwich updated. Your current order is unchanged.'))close();return}
 if(editIndex===null)cart.push(line);else cart[editIndex]=line;
 const state=Deli.selectionState(activeProduct,ids);
 if(state.pendingPrice)discoveryEvent('price_confirmation');
 if(state.pendingAvailability)discoveryEvent('availability_confirmation');
 // Adding the first item can bring the order sidebar into the desktop grid.
 // Keep the sandwich the customer just chose at the same height on the screen.
 const card = editIndex === null && cart.length === 1 && document.body.classList.contains('menu-page')
   ? lastFocus?.closest?.('#products .product') : null;
 const position = card?.getBoundingClientRect();
 bagSave();
 close();
 if (position && position.bottom > 0 && position.top < innerHeight && card.isConnected) {
   const shift = card.getBoundingClientRect().top - position.top;
   if (Math.abs(shift) > 1) window.scrollBy({top: shift, behavior: 'instant'});
 }
 toast(state.requiresConfirmation?`Saved. Price or availability will be confirmed ${confirmWhen()}.`:editIndex===null?'Added to your order.':'Your order is updated.');
}

function persistUsuals(next,message){
 if(!window.DeliUsuals?.write(next)){toast('This browser could not save My Usuals. Allow site storage and try again.');return false}
 usuals=next;if(savedOnly)renderMenu();else renderLunchShortcut();if(message)toast(message);return true;
}
function openSaveUsual(index){
 const line=cart[index],product=line&&item(line.menu_item_id);if(!line||!product)return toast('Review this sandwich before saving it.');
 if(usuals.length>=window.DeliUsuals.maximum)return toast('My Usuals is full. Delete one before saving another.');
 open(`<div class="modal-pad">${head('Save as My Usual')}<p class="detail-copy">Keep ${esc(product.name)} with this exact bread, toasting, toppings, removals, note, and quantity.</p><label class="field" for="usual-name">Name this order</label><input id="usual-name" maxlength="50" autocomplete="off" placeholder="My regular" value="${esc(product.name)}"><button class="primary full" data-action="usual-save-confirm" data-line-index="${index}">Save exact order</button><p class="fine">The deli confirms price and availability ${confirmWhen()}.</p></div>`,'usual');
 $('#usual-name')?.select();
}
function saveUsual(index){
 const line=cart[index];if(!line)return toast('That bag item is no longer available.');
 try{const entry=window.DeliUsuals.create({name:$('#usual-name')?.value,line});if(persistUsuals(window.DeliUsuals.upsert(usuals,entry),'Saved to My Usuals.'))close()}catch(error){toast(error.message);$('#usual-name')?.focus()}
}
function openRenameUsual(id){
 const entry=usuals.find(value=>value.id===id);if(!entry)return;
 open(`<div class="modal-pad">${head('Rename My Usual')}<label class="field" for="usual-name">Name</label><input id="usual-name" maxlength="50" autocomplete="off" value="${esc(entry.name)}"><button class="primary full" data-action="usual-rename-confirm" data-usual-id="${esc(id)}">Save name</button></div>`,'usual');$('#usual-name')?.select();
}
function renameUsual(id){try{if(persistUsuals(window.DeliUsuals.rename(usuals,id,$('#usual-name')?.value),'Name updated.'))close()}catch(error){toast(error.message);$('#usual-name')?.focus()}}
function deleteUsual(id){
 const entry=usuals.find(value=>value.id===id);if(!entry)return;
 if(!confirm(`Delete “${entry.name}” from My Usuals?`))return;
 persistUsuals(usuals.filter(value=>value.id!==id),'Removed from My Usuals.');
}
function addUsual(id){
 const entry=usuals.find(value=>value.id===id),status=usualStatus(entry);if(!status.ok)return toast(status.reason);
 cart.push(structuredClone(status.line));
 if(usuals[0]?.id!==id){
  const recent=window.DeliUsuals.upsert(usuals,entry);
  if(window.DeliUsuals.write(recent))usuals=recent;
 }
 bagSave();toast(entry.name+' added. Check your bag before ordering.');
}
function groupBagMarkup(){
 if(!groupContext?.group_id||!groupContext?.participant_id||!groupContext?.participant_token||!cart.length)return'';
 const blocked=cart.some(line=>lineNeedsReview(line)||lineState(line).requiresConfirmation);
 return`<div class="group-bag-action"><p><strong>GROUP LUNCH</strong><br>${esc(groupContext.display_name||'Your sandwich')}</p><button class="secondary full" data-action="group-contribution" ${blocked?'disabled':''}>Save this bag to the group</button><button class="text-link full" data-action="leave-group">Leave this group</button>${blocked?'<p class="fine">Review unavailable or unconfirmed choices before saving this contribution.</p>':''}</div>`;
}
function decorateGroupBags(){
 document.querySelectorAll('#bag-panel,.modal-pad').forEach(host=>{const existing=host.querySelector(':scope > .group-bag-action, .bag-meta + .group-bag-action');if(existing&&!groupContext)existing.remove();if(existing||!groupContext||!cart.length)return;const anchor=host.querySelector('.bag-meta');if(anchor)anchor.insertAdjacentHTML('beforebegin',groupBagMarkup())});
}
async function saveGroupContribution(button){
 if(!groupContext||!Deli.connected)return toast('Open this group on the connected ordering address before saving your sandwich.');
 button.disabled=true;button.textContent='Saving to group…';
 try{
  const body={expected_version:Number(groupContext.version||0),display_name:groupContext.display_name,items:structuredClone(cart)},response=await Deli.request(`/groups/${encodeURIComponent(groupContext.group_id)}/participants/${encodeURIComponent(groupContext.participant_id)}`,'PUT',body,groupContext.participant_token),participant=response.participant||response;
  groupContext={...groupContext,display_name:participant.display_name||groupContext.display_name,version:Number(participant.version??response.version??groupContext.version)};
  if(!save('wd-group-context-v1',groupContext))throw new Error('The contribution was accepted, but this browser could not save its updated private access. Keep this page open and contact the organizer.');
  open(`<div class="modal-pad">${head('Saved to the group')}<p class="info-line">The organizer can now see your order under ${esc(groupContext.display_name||'your name')}.</p><p class="fine">Saving again replaces your contribution with the current bag. The organizer makes the single payment after contributions close.</p><button class="primary full" data-action="close">Keep browsing</button></div>`,'group');
 }catch(error){toast(error.message);button.disabled=false;button.textContent='Save this bag to the group'}
}
function leaveGroup(){if(!groupContext||!confirm('Leave this group on this device? Your last saved contribution stays with the organizer.'))return;groupContext=null;save('wd-group-context-v1',null);decorateGroupBags();renderBag();toast('Group access removed from this device.')}

function officialOrder(){window.open(officialOrderURL,'_blank','noopener,noreferrer')}
function cartFingerprint(lines=cart){return JSON.stringify(lines.map(line=>({menu_item_id:line.menu_item_id,quantity:line.quantity,option_ids:line.option_ids||[],note:line.note||''})))}
function saveHistory(entry){const index=history.findIndex(item=>item.id===entry.id);if(index>=0)history[index]={...history[index],...entry};else history.unshift(entry);history=retainedHistory(history);return save('wd-connected-orders-v1',history)}
function privateOrderEntry(orderID){if(!orderID)return null;if(pending?.id===orderID&&pending?.token)return pending;return history.find(entry=>entry?.id===orderID&&entry?.token)||null}
function unavailableRequestedOrder(){open(`<div class="modal-pad">${head('Private order status unavailable')}<p class="info-line">This browser does not have private access to that order. Open it from the browser that started payment, or call the deli for help.</p><a class="secondary full" href="tel:+18176705729">Call the deli</a><button class="text-link full" data-action="close" style="margin-top:10px">Back to the menu</button></div>`,'status-unavailable')}
function saveCheckoutAttempt(value){checkoutAttempt=value;return save('wd-checkout-attempt-v1',value)}
function persistPendingRecovery(value){if(!save('wd-pending-checkout-v1',value))return false;const stored=read('wd-pending-checkout-v1',null);return stored?.id===value.id&&stored?.token===value.token}
function attemptStorageWarning(){replaceDialog(`<div class="modal-pad">${head('Browser storage needed')}<p class="info-line">No checkout request was sent. This browser must be able to save the protected retry record before an order can be opened.</p><p class="fine">Allow site data or free browser storage, then try saving again. The same checkout request will be used.</p><button class="primary full" data-action="retry-attempt-save">Try saving again</button><button class="text-link full" data-action="close" style="margin-top:10px">Keep browsing</button></div>`)}
function recoveryStorageWarning(){replaceDialog(`<div class="modal-pad">${head('Save order recovery')}<p class="info-line">The ordering service returned this order, but the browser could not save its private recovery key. The payment page has not been opened by this action.</p><p class="fine">Do not start another order. Allow site data or free browser storage, then save this same order response and continue. This does not request a new checkout.</p><button class="primary full" data-action="retry-recovery-save">Try saving again</button><button class="text-link full" data-action="close" style="margin-top:10px">Keep this page open</button></div>`)}
const loopbackHosts=['localhost','127.0.0.1','[::1]'];
function loopbackAPI(){try{return loopbackHosts.includes(new URL(Deli.apiRoot||location.origin,location.href).hostname)}catch{return false}}
function secureCheckoutURL(value){if(typeof value!=='string'||!value.trim())return'';try{const url=new URL(value,location.href),localCheckout=loopbackHosts.includes(url.hostname),stripeCheckout=url.protocol==='https:'&&url.hostname==='checkout.stripe.com',localTest=loopbackAPI()&&localCheckout&&['http:','https:'].includes(url.protocol);return !url.username&&!url.password&&(stripeCheckout||localTest)?url.href:''}catch{return''}}
function pickupStamp(value){
 if(!value||!Number.isFinite(Date.parse(value)))return '';
 return new Date(value).toLocaleString('en-US',{timeZone:'America/Chicago',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
}
function orderHelp(order){
 const digits=String(globalThis.DeliContent?.current?.site?.phone||'').replace(/[^0-9]/g,'');
 const phone=/^1?[2-9][0-9]{2}[2-9][0-9]{6}$/.test(digits)?digits.slice(-10):'8176705729';
 const lines=Array.isArray(order.items)?order.items.filter(line=>line?.name):[];
 const title=(line,i)=>`Item ${i+1} · ${line.recipient_name||line.name}`;
 return `<details class="order-help" data-order="${esc(order.id)}"><summary>Order details &amp; help</summary>
 ${lines.length>1?`<label for="help-choice">Which item?</label><select id="help-choice">${lines.map((line,i)=>`<option value="${i}">${esc(title(line,i))}</option>`).join('')}</select>`:''}
 ${lines.map((line,i)=>{
  const choices=Array.isArray(line.option_names)?line.option_names:Array.isArray(line.options)?line.options.map(o=>typeof o==='string'?o:o?.name):[];
  return `<div class="help-item" data-help-item="${i}" ${i?'hidden':''}><strong>${esc(line.quantity||1)} × ${esc(line.name)}${line.recipient_name?' · For '+esc(line.recipient_name):''}</strong>
   <span>${esc(choices.filter(Boolean).join(', ')||'As listed')}</span>${line.note?`<span>Request · ${esc(line.note)}</span>`:''}</div>`;
 }).join('')}
 <p>When you call, mention <b>${esc(order.id)}</b>${order.pickup_name?' for '+esc(order.pickup_name):''}.</p>
 <a class="secondary full" href="tel:+1${phone}">Call the deli · ${phone.slice(0,3)}-${phone.slice(3,6)}-${phone.slice(6)}</a>
 </details>`;
}
function syncHelpItem(){
 const choice=$('#help-choice');
 if(choice)dialog.querySelectorAll('[data-help-item]').forEach(el=>{el.hidden=el.dataset.helpItem!==choice.value});
}

function pickupTimeLabel(value){const date=value?new Date(value):null;return date&&!Number.isNaN(date.valueOf())?date.toLocaleTimeString('en-US',{timeZone:'America/Chicago',hour:'numeric',minute:'2-digit'}):''}
function quotePickupLabel(currentQuote){const pickup=currentQuote?.pickup,promised=pickupStamp(pickup?.promised_at);return promised?'Pickup promised for '+promised:'About '+Number(currentQuote?.prep_minutes||pickup?.estimate_minutes||settings.prep_minutes||20)+' minutes'}
async function choosePickupTime(){
 open(`<div class="modal-pad">${head('Choose a pickup time')}<p>Checking what the kitchen can reasonably promise…</p></div>`,'checkout');
 const requestGeneration=viewRequestGeneration,itemCount=cart.reduce((sum,line)=>sum+line.quantity,0),complexity=Math.min(200,cart.reduce((sum,line)=>sum+line.quantity*(1+Math.min(4,Math.ceil((line.option_ids||[]).length/4))),0));
 try{
  const params=new URLSearchParams({item_count:String(Math.max(1,itemCount)),complexity_units:String(Math.max(1,complexity))});if(LunchTools.target())params.set('date',LunchTools.target().slice(0,10));const response=await Deli.request('/pickup/slots?'+params);
  if(requestGeneration!==viewRequestGeneration||!dialog.open||dialog.dataset.view!=='checkout')return;
  const slots=LunchTools.pickSlots(response),publishedPromise=response.mode==='automatic'?response.recommendation||slots[0]?.promised_at||'':slots[0]?.promised_at||response.recommendation||'',visibility=response.external_workload_visible===false?'<p class="fine">Walk-in or phone demand may not be visible yet. Staff can add a rush delay or pause ordering at any time.</p>':'';
  const asap=publishedPromise?`<button class="pickup-choice" data-pickup-at="${esc(publishedPromise)}"><strong>${LunchTools.target()?'Earliest':'ASAP'}</strong><span>Ready by ${esc(pickupStamp(publishedPromise))}</span></button>`:'',scheduled=slots.filter(slot=>slot.promised_at!==publishedPromise).slice(0,7).map(slot=>{const start=pickupTimeLabel(slot.starts_at),promise=pickupTimeLabel(slot.promised_at),window=start&&promise?start+'–'+promise:promise;return`<button class="pickup-choice" data-pickup-at="${esc(slot.promised_at)}"><strong>${esc(window)}</strong><span>Ready by ${esc(pickupStamp(slot.promised_at))}</span></button>`}).join(''),choices=asap+scheduled;
  replaceDialog(`<div class="modal-pad">${head('Choose a pickup time')}<p class="detail-copy">Times are local to Grapevine. Your pickup time is reserved when checkout creates your order.</p>${LunchTools.windows(response)}${choices?`<div class="pickup-choices">${choices}</div>`:'<p class="info-line">No pickup window is available in the current schedule. Keep your bag and try again later, or call the deli.</p><a class="secondary full" href="tel:+18176705729">Call the deli</a>'}${visibility}<p class="fine">A paid order keeps the promise recorded at checkout. If the kitchen later reports a delay, the updated status is shown separately.</p></div>`);
 }catch(error){
  if(requestGeneration!==viewRequestGeneration)return;if(LunchTools.target()){replaceDialog(`<div class="modal-pad">${head('Pickup times unavailable')}<p>We couldn’t check your deadline. Your order is still in your bag.</p><button class="primary" data-action="bag">Review bag</button></div>`);return}
  selectedPickupAt=null;toast('Live pickup windows are unavailable. The kitchen’s current estimate will be used.');checkout();
 }
}
function checkoutLines(currentQuote){return `<div class="checkout-lines">${currentQuote.items.map(line=>`<p><span>${line.quantity} × ${esc(line.name)}<small>${esc([...(line.option_names||[]),line.note].filter(Boolean).join(' · '))}</small></span><strong>${money(line.line_cents)}</strong></p>`).join('')}</div><div class="money-row"><span>Subtotal</span><span>${money(currentQuote.subtotal_cents)}</span></div><div class="money-row"><span>Sales tax</span><span>${money(currentQuote.tax_cents)}</span></div><div class="money-row total"><span>Total</span><span>${money(currentQuote.total_cents)}</span></div>`}
function renderCheckoutReview(message=''){
 const attempt=checkoutAttempt;if(!attempt?.quote)return;
 quote=attempt.quote;checkoutKey=attempt.idempotency_key;
 if(attempt.body){
  replaceDialog(`<div class="modal-pad">${head('Continue secure checkout')}<p class="fine">Pickup for ${esc(attempt.body.pickup_name)} · ${esc(quotePickupLabel(attempt.quote))}</p>${checkoutLines(attempt.quote)}${message?`<p class="info-line">${esc(message)}</p>`:'<p class="info-line">This exact checkout is saved. Retrying sends the same checkout, so it cannot create a second order.</p>'}<button class="primary full" data-action="retry-payment">Continue to secure payment · ${money(attempt.quote.total_cents)}</button><button class="text-link full" data-action="close" style="margin-top:10px">Keep browsing</button></div>`);
  return;
 }
 replaceDialog(`<div class="modal-pad">${head('Review your order')}<p class="fine">Pickup at 601 S Main Street · ${esc(quotePickupLabel(quote))}</p><button class="secondary full" data-action="change-pickup">Change pickup time</button>${checkoutLines(quote)}<div class="checkout-customer"><label class="field" for="pickup-name">Pickup name</label><input id="pickup-name" autocomplete="name" maxlength="80" required><div class="checkout-contact"><label class="field" for="pickup-email">Email <span class="fine">Optional</span></label><input id="pickup-email" type="email" autocomplete="email" maxlength="254"><label class="field" for="pickup-phone">Phone <span class="fine">Optional</span></label><input id="pickup-phone" type="tel" autocomplete="tel" maxlength="30"></div></div><p class="fine">Continue to the secure payment page. Your order reaches the kitchen only after payment is confirmed.</p><button class="primary full" data-action="start-payment">Continue to secure payment · ${money(quote.total_cents)}</button></div>`);
}

function changePickupTime(){
 if(checkoutAttempt?.body)return;
 const previous=checkoutAttempt;if(!saveCheckoutAttempt(null)){checkoutAttempt=previous;toast('Allow site storage before changing the saved pickup time.');return}
 quote=null;checkoutKey=null;selectedPickupAt=undefined;choosePickupTime();
}

async function checkout(){
 if(!cart.length&&!checkoutAttempt?.body)return;
 if(!checkoutAttempt?.body&&cart.some(line=>lineState(line).requiresConfirmation)){open(`<div class="modal-pad">${head('Confirmation needed')}<p class="detail-copy">One or more custom choices still need the deli to confirm availability or price. Your choices are saved, but this order cannot be charged until those details are approved.</p><button class="primary full" data-action="bag">Review your order</button></div>`,'checkout');return}
 if(!Deli.connected){if(checkoutAttempt?.body){open(`<div class="modal-pad">${head('Checkout saved')}<p>Your secure checkout request is saved, but online ordering cannot be reached right now.</p><p class="info-line">Try again when the connection is restored. No order is treated as paid until payment is confirmed.</p><button class="secondary full" data-action="close">Back to the menu</button></div>`,'checkout');return}return officialOrder()}
 if(Deli.config.checkout_enabled!==true&&!checkoutAttempt?.body)return officialOrder();
 if(!checkoutAttempt?.body&&(settings.checkout_enabled!==true||settings.accepting_orders===false||settings.open_now===false)){open(`<div class="modal-pad">${head(settings.open_now===false?'Online pickup is closed':'Online ordering paused')}<p>Your bag is saved. Check back when online pickup is accepting orders.</p><button class="secondary full" data-action="close">Back to the menu</button></div>`,'checkout');return}
 if(!checkoutAttempt?.quote&&selectedPickupAt===undefined)return choosePickupTime();
 open(`<div class="modal-pad">${head('Review your order')}<p>Checking current prices and availability…</p></div>`,'checkout');
 const requestGeneration=viewRequestGeneration;
 try{
  const validAttempt=checkoutAttempt?.quote&&checkoutAttempt?.idempotency_key&&Array.isArray(checkoutAttempt?.lines),sameBag=validAttempt&&checkoutAttempt.cart_fingerprint===cartFingerprint(),notExpired=!checkoutAttempt?.quote?.expires_at||new Date(checkoutAttempt.quote.expires_at)>new Date();
  if(validAttempt&&(checkoutAttempt.body||sameBag&&notExpired))renderCheckoutReview();
  else{
   saveCheckoutAttempt(null);
   const requestedLines=structuredClone(cart),requestedFingerprint=cartFingerprint(requestedLines);
   const quoteRequest={fulfillment:'pickup',items:requestedLines};if(selectedPickupAt)quoteRequest.requested_pickup_at=selectedPickupAt;
   const response=await Deli.request('/quotes','POST',quoteRequest);
   if(requestGeneration!==viewRequestGeneration||!dialog.open||dialog.dataset.view!=='checkout')return;
   if(requestedFingerprint!==cartFingerprint()){
    replaceDialog(`<div class="modal-pad">${head('Your bag changed')}<p class="info-line">Your bag changed while prices were being checked. Review the updated items before continuing.</p><button class="primary full" data-action="bag">Review your bag</button></div>`);return;
   }
   quote=response;checkoutKey=Deli.uid('checkout_');
   saveCheckoutAttempt({quote,idempotency_key:checkoutKey,cart_fingerprint:requestedFingerprint,lines:requestedLines,body:null,created_at:new Date().toISOString()});renderCheckoutReview();
  }
 }catch(e){if(requestGeneration!==viewRequestGeneration||!dialog.open||dialog.dataset.view!=='checkout')return;discoveryEvent('checkout_error');replaceDialog(`<div class="modal-pad">${head('Update your order')}<p>${esc(e.message)}</p><button class="primary full" style="margin-top:20px" data-action="bag">Back to your bag</button></div>`);await refresh()}
}

async function submitCheckout(button){
 const attempt=checkoutAttempt;if(!attempt?.body)return checkout();
 if(!saveCheckoutAttempt(attempt)){attemptStorageWarning();return}
 button.disabled=true;button.textContent='Opening secure payment…';
 try{
  const response=await Deli.request('/checkouts','POST',attempt.body),paymentURL=response.checkout_url===null?'':secureCheckoutURL(response.checkout_url);
  if(!response.order_id||!response.lookup_token||(response.checkout_url!==null&&!paymentURL))throw Object.assign(new Error('The payment service returned an incomplete or unsafe response.'),{code:'invalid_checkout_response'});
  pending={id:response.order_id,token:response.lookup_token,checkout_url:paymentURL,checkout_expires_at:response.checkout_expires_at,payment_status:response.payment_status,status:response.status,lines:structuredClone(attempt.lines),cart_fingerprint:attempt.cart_fingerprint,time:new Date().toISOString(),total:attempt.quote.total_cents,pickup_name:attempt.body.pickup_name,email:attempt.body.email||'',phone:attempt.body.phone||''};
  if(!persistPendingRecovery(pending)){recoveryStorageWarning();return}
  saveHistory(pending);saveCheckoutAttempt(null);if(paymentURL)location.assign(paymentURL);else await showOrder(pending);
 }catch(error){
  discoveryEvent('checkout_error');
  if(['quote_expired','item_sold_out','ordering_paused'].includes(error.code)){saveCheckoutAttempt(null);replaceDialog(`<div class="modal-pad">${head('Review your order')}<p>${esc(error.message)}</p><p class="info-line">Your bag is unchanged. Review it to get a new total before trying again.</p><button class="primary full" data-action="bag">Back to your bag</button></div>`);return}
  renderCheckoutReview(error.message+' Retrying uses the same protected request, so it will not create a second order.');
 }
}

async function startPayment(button){
 const name=$('#pickup-name')?.value.trim(),email=$('#pickup-email')?.value.trim(),phone=$('#pickup-phone')?.value.trim();
 if(!name){toast('Enter the name for pickup.');$('#pickup-name')?.focus();return}
 if(email&&!$('#pickup-email').checkValidity()){toast('Enter a valid email address.');$('#pickup-email').focus();return}
 const body={quote_id:quote.quote_id,idempotency_key:checkoutKey,pickup_name:name};if(email)body.email=email;if(phone)body.phone=phone;
 if(!saveCheckoutAttempt({...checkoutAttempt,body})){attemptStorageWarning();return}await submitCheckout(button);
}

async function retryAttemptSave(button){if(!checkoutAttempt?.body)return checkout();button.disabled=true;if(!saveCheckoutAttempt(checkoutAttempt)){button.disabled=false;attemptStorageWarning();return}await submitCheckout(button)}
async function retryRecoverySave(button){if(!pending?.id||!pending?.token)return;button.disabled=true;if(!persistPendingRecovery(pending)){button.disabled=false;recoveryStorageWarning();return}saveHistory(pending);saveCheckoutAttempt(null);const paymentURL=secureCheckoutURL(pending.checkout_url);if(paymentURL)location.assign(paymentURL);else await showOrder(pending)}

function paidStatus(value){return ['paid','partially_refunded','refunded'].includes(value)}
function paymentDetails(order){
 const totalCents=Math.max(0,Number(order?.total_cents)||0),refundedCents=Math.max(0,Math.min(totalCents,Number(order?.refunded_cents)||0)),fullyRefunded=order?.payment_status==='refunded',partiallyRefunded=order?.payment_status==='partially_refunded'||(!fullyRefunded&&refundedCents>0);
 return {totalCents,refundedCents,remainingCents:Math.max(0,totalCents-refundedCents),fullyRefunded,partiallyRefunded};
}
function isCateringDeposit(entry,order){return order?.fulfillment==='catering_deposit'||entry?.fulfillment==='catering_deposit'||[...(order?.items||[]),...(entry?.lines||[])].some(line=>line?.menu_item_id==='catering-deposit')}
function customerStatusName(status){return({pending_payment:'Waiting for payment',payment_failed:'Payment failed',expired:'Expired',new:'Received',preparing:'Preparing',ready:'Ready for pickup',completed:'Picked up',cancelled:'Cancelled'}[status]||String(status||'Unknown').replaceAll('_',' '))}
function refundNotice(order){
 const payment=paymentDetails(order);
 if(payment.fullyRefunded)return `<p class="info-line"><strong>Full refund recorded: ${money(payment.refundedCents||payment.totalCents)}.</strong> The payment record shows no paid balance remaining.</p>`;
 if(payment.partiallyRefunded)return `<p class="info-line"><strong>Partial refund recorded: ${money(payment.refundedCents)}.</strong> Remaining paid amount: ${money(payment.remainingCents)}.</p>`;
 return'';
}
function notificationsMarkup(entry,order){
 const preferences=order?.notifications||order?.notification_preferences||entry?.notifications||{},email=Boolean(entry?.email),phone=Boolean(entry?.phone);
 return`<details class="notification-settings"><summary>Ready-for-pickup alerts</summary><div><label><input id="ready-email" type="checkbox" ${preferences.email_ready?'checked':''} ${email?'':'disabled'}> Email me when it is ready</label>${email?'':'<p class="fine">No email was provided for this order.</p>'}<label><input id="ready-sms" type="checkbox" ${preferences.sms_ready?'checked':''} ${phone?'':'disabled'}> Text me when it is ready</label>${phone?'':'<p class="fine">No phone number was provided for this order.</p>'}<button class="secondary full" data-action="save-notifications">Save alert choices</button><p class="fine">The service reports whether each channel is connected. App notifications are managed in the iPhone or Android app. Only a kitchen update to Ready sends a ready alert.</p></div></details>`;
}
async function saveNotifications(button){
 if(!trackedOrder?.id||!trackedOrder?.token)return toast('Private order access is unavailable.');
 const body={email_ready:Boolean($('#ready-email')?.checked),sms_ready:Boolean($('#ready-sms')?.checked),push_ready:false};button.disabled=true;
 try{
  const response=await Deli.request('/orders/'+encodeURIComponent(trackedOrder.id)+'/notifications','PUT',body,trackedOrder.token),result=response.notifications||response,channels=result.channels||{};
  trackedOrder.notifications={email_ready:Boolean(result.email_ready),sms_ready:Boolean(result.sms_ready),push_ready:Boolean(result.push_ready)};saveHistory(trackedOrder);
  const labels=Object.entries(channels).filter(([,value])=>typeof value==='string').map(([key,value])=>key.replace('_',' ')+': '+value.replaceAll('_',' '));toast(labels.length?labels.join(' · '):'Alert choices saved.');
 }catch(error){toast(error.message)}finally{if(button.isConnected)button.disabled=false}
}
async function showOrder(entry){
 if(!entry?.id||!entry?.token)return;
 if(statusInFlight?.id===entry.id&&statusInFlight.generation===statusRequestGeneration)return;
 const requestGeneration=++statusRequestGeneration,requestedOrderID=entry.id;trackedOrder=entry;statusInFlight={id:entry.id,generation:requestGeneration};
 try{
  const response=await Deli.request('/orders/'+encodeURIComponent(entry.id),'GET',undefined,entry.token),order=response.order||response;
  if(requestGeneration!==statusRequestGeneration||trackedOrder?.id!==requestedOrderID)return;
  const current={...entry,promised_at:order.promised_at,status:order.status,payment_status:order.payment_status,total:order.total_cents??entry.total,pickup_name:order.pickup_name||entry.pickup_name,fulfillment:order.fulfillment||entry.fulfillment,lines:Array.isArray(order.items)?order.items:entry.lines,checkout_url:Object.prototype.hasOwnProperty.call(order,'checkout_url')?secureCheckoutURL(order.checkout_url):entry.checkout_url,checkout_expires_at:Object.prototype.hasOwnProperty.call(order,'checkout_expires_at')?order.checkout_expires_at:entry.checkout_expires_at,updated_at:order.updated_at,time:entry.time||order.created_at};
  const historySaved=saveHistory(current),paid=paidStatus(order.payment_status),failed=['payment_failed','failed','expired'].includes(order.payment_status)||['payment_failed','expired'].includes(order.status),disputed=order.payment_status==='disputed',payment=paymentDetails(order),refund=refundNotice(order),cateringDeposit=isCateringDeposit(current,order);
  if((paid||disputed)&&pending?.id===entry.id){if(cartFingerprint()===pending.cart_fingerprint){cart=[];save('wd-platform-bag',cart)}if(historySaved){pending=null;save('wd-pending-checkout-v1',null)}renderBag()}
  if(failed&&pending?.id===entry.id&&historySaved){pending=null;save('wd-pending-checkout-v1',null);renderBag()}
  const signature=JSON.stringify([order.id,order.status,order.payment_status,order.fulfillment,order.promised_at,order.latest_delay,order.items,order.pickup_name,order.updated_at,order.refunded_cents,order.timeline,order.checkout_url,order.checkout_expires_at]);
  if(dialog.open&&dialog.dataset.view==='status'&&signature===trackedOrderSignature)return;
  const openHelp=dialog.open&&dialog.dataset.view==='status'&&dialog.querySelector?.('.order-help[open]');
  const keepChoice=openHelp&&openHelp.dataset.order===order.id&&JSON.stringify(entry.lines)===JSON.stringify(order.items);
  const helpIndex=keepChoice?openHelp.querySelector('select')?.value:null;
  trackedOrder=current;trackedOrderSignature=signature;
  const states=['new','preparing','ready','completed'],names=['Order received','Preparing your order','Ready for pickup','Picked up'],index=states.indexOf(order.status);
  const returnURL=secureCheckoutURL(current.checkout_url);
  const expiry=current.checkout_expires_at?new Date(current.checkout_expires_at):null,expiryText=expiry&&!Number.isNaN(expiry.valueOf())?expiry.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'';
  let title=cateringDeposit?'Catering deposit pending':'Payment confirmation pending',body=`<p class="info-line">${cateringDeposit?'The deposit is waiting for payment confirmation.':'The kitchen has not received this order yet. Payment confirmation can take a moment.'}</p>${returnURL?`<a class="primary full" href="${esc(returnURL)}">Return to secure payment ↗</a><p class="fine">This payment page remains available ${expiryText?'until '+esc(expiryText):'until it expires'}, even if new orders are paused.</p>`:`<p class="info-line">The secure payment link is no longer available. ${cateringDeposit?'Check the catering request before trying again.':'Your bag remains saved while this status is checked.'}</p>`}`;
  if(failed){title=cateringDeposit?'Catering deposit not completed':'Payment not completed';body=cateringDeposit?'<p class="info-line">No deposit payment was confirmed. Open the catering request to review the current quote before trying again.</p><a class="primary full" href="catering.html">View catering request</a>':'<p class="info-line">Your bag is still saved. Review it before trying payment again.</p><button class="primary full" data-action="bag">Review your bag</button>'}
  if(disputed){title=cateringDeposit?'Catering deposit under review':'Payment under review';body=`<p class="info-line">The payment processor reported a dispute on this ${cateringDeposit?'deposit':'order'}. Call the deli if you need help with the payment record.</p>${refund}<a class="secondary full" href="tel:+18176705729">Call the deli</a>`}
  if(paid&&cateringDeposit){const remaining=Math.max(0,Number(current.catering_quote_total||0)-Number(order.total_cents??entry.total??0));title=payment.fullyRefunded?'Catering deposit refunded':'Catering deposit confirmed';body=`<div class="success-circle" aria-hidden="true">${payment.fullyRefunded?'↩':'✓'}</div>${refund}${payment.fullyRefunded?'':`<p class="info-line">The deli has a confirmed deposit for this catering request.</p>${remaining?`<p class="fine">Quote amount remaining after this deposit: <strong>${money(remaining)}</strong>. Check the request for the agreed payment terms.</p>`:''}`}<p class="fine">This confirms payment only. It does not mean the catering order is ready for pickup or delivery.</p><a class="primary full" href="catering.html">View catering request</a>`}
  else if(paid){title=payment.fullyRefunded?'Order refunded':order.status==='cancelled'?'Order cancelled':order.status==='ready'?'Your order is ready':order.status==='completed'?'Pickup complete':order.status==='preparing'?'In the kitchen':'Order received';body=payment.fullyRefunded?`<div class="success-circle" aria-hidden="true">↩</div>${refund}<p class="fine">Kitchen record: ${esc(customerStatusName(order.status))}.</p>`:`${order.status==='cancelled'?'<p class="info-line">This order was cancelled.</p>':`<ol class="step-list">${states.map((state,i)=>`<li class="${i<index?'done':i===index?'current':''}">${names[i]}<small>${i===index?'Current kitchen status':i<index?'Complete':'Waiting'}</small></li>`).join('')}</ol>`}${refund}`}
  const when=!cateringDeposit&&paid&&!payment.fullyRefunded&&order.status!=='cancelled'?pickupStamp(order.promised_at):'';
  const html=`<div class="modal-pad">${head(title)}<p><strong>${esc(order.id)}</strong> · ${esc(order.pickup_name||entry.pickup_name||'Pickup')}</p><p class="fine">${money(order.total_cents??entry.total??0)} · ${cateringDeposit?'Catering request payment':'601 S Main Street, Grapevine'}</p>${when&&order.latest_delay?LunchTools.delay(order,when):when?`<p class="pickup-stamp">Scheduled pickup <strong>${esc(when)}</strong></p>`:''}${body}${!cateringDeposit&&paid&&order.status==='completed'?`<button class="secondary full" data-lunch="receipt" data-id="${esc(order.id)}">Save this lunch</button>`:''}${cateringDeposit?'':(paid?orderHelp(order):'')+(paid&&!payment.fullyRefunded&&['new','preparing'].includes(order.status)?notificationsMarkup(current,order):'')}<button class="secondary full" data-action="refresh-order">Refresh status</button><button class="text-link full" data-action="close" style="margin-top:10px">Back to the menu</button></div>`;
  if(dialog.open&&dialog.dataset.view==='status')replaceDialog(html);else open(html,'status');
  if(openHelp&&openHelp.dataset.order===order.id&&dialog.querySelector('.order-help')){
   dialog.querySelector('.order-help').open=true;
   if(keepChoice&&helpIndex&&$('#help-choice')){$('#help-choice').value=helpIndex;syncHelpItem()}
  }
 }catch(e){
  if(requestGeneration!==statusRequestGeneration||trackedOrder?.id!==requestedOrderID)return;
  // A good refresh after a failed poll must repaint even if the order has not changed.
  trackedOrderSignature='';
  const returnURL=secureCheckoutURL(entry.checkout_url),expiry=entry.checkout_expires_at?new Date(entry.checkout_expires_at):null,expired=expiry&&!Number.isNaN(expiry.valueOf())&&expiry<=new Date(),cateringDeposit=isCateringDeposit(entry);
  const cached=!cateringDeposit&&['paid','partially_refunded'].includes(entry.payment_status)&&['new','preparing','ready','completed'].includes(entry.status);
  const when=cached?pickupStamp(entry.promised_at):'';
  const lastKnown=cached?`<p class="pickup-stamp">Saved order · ${esc(entry.id)}${entry.pickup_name?' · '+esc(entry.pickup_name):''}${when?`<strong>${esc(when)}</strong>`:''}</p>
   ${orderHelp({id:entry.id,pickup_name:entry.pickup_name,items:entry.lines})}`:'';
  const message=cateringDeposit?'We could not refresh the deposit payment status. Your catering request is saved on this device.':cached?'These are the last saved details. Check again or call the deli to confirm before leaving.':'We could not refresh payment or kitchen status. Check again before placing another order.';
  const html=`<div class="modal-pad">${head('Status temporarily unavailable')}<p class="info-line">${message}</p>${lastKnown}${!paidStatus(entry.payment_status)&&returnURL&&!expired?`<a class="primary full" href="${esc(returnURL)}">Return to secure payment ↗</a>`:''}${cateringDeposit?'<a class="secondary full" href="catering.html">View catering request</a>':''}<button class="secondary full" data-action="refresh-order">Try status again</button><button class="text-link full" data-action="close" style="margin-top:10px">Back to the menu</button></div>`;
  if(dialog.open&&dialog.dataset.view==='status'){
   const help=dialog.querySelector?.('.order-help[open]'),choice=help?.querySelector('select')?.value;
   replaceDialog(html);
   if(help&&help.dataset.order===entry.id&&dialog.querySelector('.order-help')){
    dialog.querySelector('.order-help').open=true;
    if(choice&&$('#help-choice')){$('#help-choice').value=choice;syncHelpItem()}
   }
  }else open(html,'status');
 }finally{if(statusInFlight?.generation===requestGeneration)statusInFlight=null}
}

function orders(){open(`<div class="modal-pad">${head('Your orders')}<p class="fine">${history.length||Deli.checkoutAvailable?'We securely check each order’s current status. Menu prices and availability are checked again when you reorder.':'Online checkout isn’t available on this site yet. Orders are placed on the deli’s ordering site or at the counter.'}</p>${history.length?history.map((entry,i)=>{const catering=isCateringDeposit(entry),summary=catering?'Catering deposit':((count)=>count+(count===1?' item':' items'))((entry.lines||[]).reduce((sum,line)=>sum+(Number(line.quantity)||0),0));return`<div class="order-history"><header><span>${esc(entry.id)}</span><span>${money(entry.total||0)}</span></header>${!catering&&paidStatus(entry.payment_status)&&entry.status!=='cancelled'&&pickupStamp(entry.promised_at)?`<p>Scheduled pickup · ${esc(pickupStamp(entry.promised_at))}</p>`:''}<p>${summary} · ${new Date(entry.time).toLocaleDateString()} · ${esc((entry.payment_status||entry.status||'pending').replaceAll('_',' '))}</p><div class="actions">${entry.token?`<button class="secondary" data-status="${i}">View status</button>`:'<span class="fine">Private status access expired</span>'}${paidStatus(entry.payment_status)&&!catering?`<button class="secondary" data-reorder="${i}">Order again ↗</button>`:''}</div></div>`}).join(''):Deli.checkoutAvailable?'<div class="empty-state"><h3>No online orders yet</h3><p>Orders placed here will appear after secure checkout begins.</p><button class="primary" data-action="browse">Browse menu</button></div>':`<div class="empty-state"><h3>No orders to show</h3><p>Orders placed with the deli don’t appear here.</p><a class="primary" href="${officialOrderURL}" target="_blank" rel="noopener">Order on the deli’s site ↗</a><button class="secondary" data-action="browse">Browse menu</button></div>`}</div>`,'orders')}
function visit(){open(`<div class="modal-pad">${head('Location and contact')}<p class="eyebrow">WEINBERGER’S DELI</p><h3>601 S Main Street<br>Grapevine, TX 76051</h3><p class="detail-copy">Pickup at our Main Street location in Grapevine.</p><div class="visit-actions"><a class="primary" href="https://www.google.com/maps/search/?api=1&query=Weinbergers+Deli+601+S+Main+St+Grapevine+TX" target="_blank" rel="noopener">Directions ↗</a><a class="secondary" href="tel:+18176705729">Call the deli</a></div><p class="fine">Check current opening hours and allergy questions directly with the deli.</p><a class="text-link" href="https://weinbergersdeli.com/" target="_blank" rel="noopener">Official website ↗</a></div>`,'visit')}
function choose(){
 $('#filter-panel').open=true;
 $('#filter-panel').scrollIntoView({behavior:'smooth',block:'center'});
 $('#include-ingredients').focus({preventScroll:true});
}

function selectedOptionIDs(){
 const ids=[...dialog.querySelectorAll('.option-choice:checked')].filter(n=>!n.hasAttribute('data-included')).map(n=>n.value);
 dialog.querySelectorAll('.modifier-count').forEach(n=>{const qty=Math.max(0,Math.min(99,Number.parseInt(n.value,10)||0));for(let i=0;i<qty;i++)ids.push(n.dataset.option)});
 return ids;
}

function optionByID(id){return(activeProduct?.option_groups||[]).flatMap(group=>group.options||[]).find(option=>option.id===id)}

function choicesConflict(first,second){
 if(!first||!second||first.id===second.id)return false;
 if((activeProduct?.option_groups||[]).some(group=>(group.exclusive_option_sets||[]).some(set=>set.includes(first.id)&&set.includes(second.id))))return true;
 if(first.ingredient_kind==='bread'&&second.ingredient_kind==='bread'&&first.action==='substitute'&&second.action==='substitute')return true;
 if(!first.ingredient_id||first.ingredient_id!==second.ingredient_id)return false;
 return first.action==='omit'||second.action==='omit'||(['add','substitute'].includes(first.action||'add')&&['add','substitute'].includes(second.action||'add'));
}

function reconcileIngredientChoice(input){
 if(!input.checked)return;
 const selected=optionByID(input.value);if(!selected)return;
 dialog.querySelectorAll('.option-choice:checked').forEach(other=>{if(other!==input&&choicesConflict(selected,optionByID(other.value)))other.checked=false});
}

function clearCustomization(){
 const defaults=new Set((activeProduct?.option_groups||[]).flatMap(group=>group.preselected_option_ids||[]));
 dialog.querySelectorAll('.option-group .option-choice').forEach(input=>{input.checked=defaults.has(input.value)});
 dialog.querySelectorAll('.option-group .modifier-count').forEach(input=>{input.value=[...defaults].filter(id=>id===input.dataset.option).length});
 const search=$('#customization-search');if(search){search.value='';filterCustomization('')}
 updateProductPrice();toast('Custom choices reset.');
}

function filterCustomization(value){
 const term=DeliDiscovery.normalize(value),groups=[...dialog.querySelectorAll('.option-group')];let visible=0;
 for(const group of groups){
  if(term&&!group.hasAttribute('data-was-open'))group.dataset.wasOpen=String(group.open);
  if(!term&&group.hasAttribute('data-was-open')){group.open=group.dataset.wasOpen==='true';delete group.dataset.wasOpen}
  let groupMatches=0;group.querySelectorAll('.customization-choice').forEach(choice=>{const match=!term||DeliDiscovery.normalize(choice.dataset.optionSearch).includes(term);choice.hidden=!match;if(match){groupMatches+=1;visible+=1}});group.hidden=groupMatches===0;if(term&&groupMatches&&group.tagName==='DETAILS')group.open=true}
 const status=$('#customization-search-status');if(status)status.textContent=term?visible+(visible===1?' matching choice.':' matching choices.'):'';
}

function clearDiscovery(historyMode='push'){
 resetVisibleItems();
 discoveryFilters={include:'',exclude:'',max:''};
 $('#include-ingredients').value='';$('#exclude-ingredients').value='';$('#max-price').value='';
 renderMenu(historyMode);
}

function syncDiscoveryURL(historyMode='replace'){
 const params=new URLSearchParams(location.search);
 for(const [key,value] of Object.entries({q:query,include:discoveryFilters.include,exclude:discoveryFilters.exclude,max:discoveryFilters.max,category:category==='All'?'':category,compare:compared.join(','),sort:sortMode==='menu'?'':sortMode,saved:savedOnly?'1':'',item:urlItem}))value?params.set(key,value):params.delete(key);
 const suffix=params.toString(),next=location.pathname+(suffix?'?'+suffix:'')+location.hash,current=location.pathname+location.search+location.hash;
 if(historyMode==='none'||next===current)return;
 if(document.body.classList.contains('ordering-app')){
  // A filter or tab updates the current menu. Only opening an item adds a
  // history entry so that the browser Back button can close its detail view.
  if(historyMode==='push'&&urlItem&&!window.history.state?.deliProduct){
   window.history.pushState({deliProduct:true},'',next);
  }else{
   window.history.replaceState(urlItem?window.history.state:null,'',next);
  }
  return;
 }
 window.history[historyMode==='push'?'pushState':'replaceState'](null,'',next);
}

function publicMenuPath(){return /\/apps\/(?:iphone|android)\/(?:index\.html)?$/.test(location.pathname)?location.pathname:location.pathname.replace(/[^/]*$/,'menu.html')}
function publicItemURL(id){return DeliDiscovery.publicURL(location.origin,publicMenuPath(),{item:id})}
function publicComparisonURL(){return DeliDiscovery.publicURL(location.origin,publicMenuPath(),{q:query,include:discoveryFilters.include,exclude:discoveryFilters.exclude,max:discoveryFilters.max,category,compare:compared,sort:sortMode,saved:savedOnly})}

function applyDiscoveryURL(){
 resetVisibleItems();
 const state=DeliDiscovery.readURLState(location.search);query=state.q;discoveryFilters={include:state.include,exclude:state.exclude,max:state.max};category=state.category;compared=state.compare;savedOnly=state.saved;sortMode=state.sort;urlItem=state.item;
 const validItem=urlItem&&item(urlItem),returningItem=!validItem&&dialog.open&&dialog.dataset.view==='product'?activeProduct?.id:'';syncMenuToolsDisclosure(false);
 $('#search').value=query;$('#include-ingredients').value=discoveryFilters.include;$('#exclude-ingredients').value=discoveryFilters.exclude;$('#max-price').value=discoveryFilters.max;$('#sort-menu').value=sortMode;
 selectBottomNav();
 if(!validItem&&dialog.open&&dialog.dataset.view==='product')close(true);
 renderMenu('none');
 if(returningItem){const target=[...document.querySelectorAll('.product-main')].find(button=>button.dataset.product===returningItem)||$('#search');target?.focus({preventScroll:true})}
 if(validItem)openProduct(urlItem,null,'none');else if(urlItem){urlItem='';syncDiscoveryURL('replace')}
 if(dialog.open&&dialog.dataset.view==='compare')showComparison();
}

function renderComparisonTray(){
 compared=[...new Set((Array.isArray(compared)?compared:[]).filter(id=>item(id)))].slice(0,3);save('wd-comparison',compared);
 document.querySelectorAll('.compare-count').forEach(el=>el.textContent=compared.length);
 $('#compare-tray').hidden=!compared.length;
 $('#compare-names').innerHTML=compared.map(id=>`<button data-compare="${esc(id)}" aria-label="Remove ${esc(item(id).name)} from comparison">${esc(item(id).name)} ×</button>`).join('');
 document.body.classList.toggle('has-comparison',!!compared.length);
}

function toggleComparison(id){
 if(compared.includes(id))compared=compared.filter(x=>x!==id);
 else {if(compared.length===3)return toast('Compare up to three items. Remove one to add another.');compared.push(id)}
 renderMenu('push');
 if(dialog.open&&dialog.dataset.view==='compare')showComparison();
}

function showComparison(){
 const chosen=compared.map(item).filter(Boolean);
 if(!chosen.length)return open(`<div class="modal-pad">${head('Compare menu items')}<p class="detail-copy">Choose up to three items. The comparison uses their current descriptions and listed base prices, then lets you open any choice to customize it.</p><button class="primary full" data-action="browse">Choose from the menu</button></div>`,'compare');
 const cells=chosen.map(p=>{
  const facts=DeliDiscovery.comparisonFacts(p,chosen);
  return `<section class="comparison-card"><div class="comparison-image">${p.image?menuImageMarkup(p,'compare',p.name):''}<button data-compare="${esc(p.id)}" aria-label="Remove ${esc(p.name)} from comparison">×</button></div><p class="eyebrow">${esc(p.category)}</p><h3><button class="comparison-choice-name" data-product="${esc(p.id)}" aria-label="Customize ${esc(p.name)}">${esc(p.name)}</button></h3><p class="comparison-price">${esc(itemPriceLabel(p))}${p.base_price_cents!=null&&p.variable_price?'<small>Starting price; choices may change it</small>':p.base_price_cents==null?'<small>Set choices, then confirm with the deli</small>':''}</p><div class="comparison-differences"><h4>Quick differences</h4><dl><div><dt>Bread stated</dt><dd>${esc(facts.bread)}</dd></div><div><dt>Cheese stated</dt><dd>${esc(facts.cheese)}</dd></div><div><dt>Description highlights</dt><dd>${esc(facts.distinctive)}</dd></div><div><dt>Base-price difference</dt><dd>${esc(facts.priceDifference)}</dd></div></dl></div><div class="comparison-description"><h4>Current menu description</h4><p>${esc(facts.build)}</p></div><button class="primary full" data-product="${esc(p.id)}">Customize ${esc(p.short_name||p.name)} ↗</button></section>`;
 }).join('');
 open(`<div class="modal-pad">${head('Compare your choices')}<p class="comparison-intro">See each item’s stated bread, cheese, description highlights, and listed base-price difference. Choose a name or button to customize it.</p><div class="comparison-grid" style="--compare-columns:${chosen.length}">${cells}</div><div class="comparison-footer"><button class="text-link" data-action="browse">Back to the menu</button><button class="secondary" data-action="share-comparison">Copy comparison link ↗</button></div><div id="comparison-share" class="comparison-share" hidden><label for="comparison-url">Comparison link</label><input id="comparison-url" type="url" readonly value="${esc(publicComparisonURL())}"><p>Select and copy this link.</p></div><p class="fine comparison-caveat">Description highlights are ingredients named for this item but not named in every compared description; they do not mean another item is made without them. Unlisted ingredients may still be present. Listed base prices can change with choices. This is not dietary or allergy guidance—ask the deli.</p></div>`,'compare');
}

function shareComparison(){
 const box=$('#comparison-share'),field=$('#comparison-url');
 if(!box||!field)return;
 box.hidden=false;field.value=publicComparisonURL();field.focus();field.select();
 const message=box.querySelector('p');
 message.textContent='Copy this address to share these choices and filters.';
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(field.value).then(()=>{if(box.isConnected)message.textContent='Link copied. Share it to open this same comparison.'}).catch(()=>{});
}

function shareItem(){
 const box=$('#item-share'),field=$('#item-url');if(!box||!field||!activeProduct)return;
 const link=LunchTools.recipeLink();
 if(!link)return;
 box.hidden=false;field.value=link;field.focus();field.select();
 const message=box.querySelector('p');message.textContent='Select and copy this link.';
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(field.value).then(()=>{if(box.isConnected)message.textContent='Recipe link copied. Special requests stay private.'}).catch(()=>{});
}

function showCategories(){
 const categories=['All','Popular',...new Set(items.map(p=>p.category))];
 open(`<div class="modal-pad">${head('Menu categories')}<div class="category-grid">${categories.map(c=>`<button class="secondary" data-category="${esc(c)}" aria-pressed="${category===c&&!savedOnly}">${esc(c==='All'?'All items':c==='Popular'?'Popular':c)}</button>`).join('')}</div></div>`,'categories');
}

let refreshingMenu=false,lastMenuResponse=null,lastCapabilities='';
async function refresh(){
 if(refreshingMenu)return;refreshingMenu=true;
 try{
  const response=await Deli.menu();
  const capabilities=Deli.mode+':'+Deli.config.checkout_enabled;
 if(response===lastMenuResponse&&capabilities===lastCapabilities)return;
 clearTimeout(loadingFallbackTimer);
  lastMenuResponse=response;lastCapabilities=capabilities;
  const signature=JSON.stringify([response.revision||response.items,response.ordering,response.connection_error,capabilities]);
  if(signature===menuSignature)return;
  menuSignature=signature;items=response.items;settings={checkout_enabled:false,...response.ordering};
  // Search suggestions share only public text from the latest menu in this tab.
  if(!response.connection_error && document.body.classList.contains('menu-page')) {
   try { sessionStorage.setItem('wd-search-items-v8', JSON.stringify(items.map(({id,name,description,category})=>({id,name,description,category})))); } catch {}
  }
  window.DeliSandwichFinder?.update(items);
  const browsingOnly=!Deli.connected||Deli.config.checkout_enabled!==true,closed=Deli.connected&&settings.open_now===false,paused=Deli.connected&&Deli.config.checkout_enabled===true&&(settings.accepting_orders===false||settings.checkout_enabled!==true);
  $('#prep-label').textContent=browsingOnly?'Browse the menu':closed?'Online pickup closed':paused?'Orders paused':'About '+settings.prep_minutes+' minutes';
  // The notice above the menu mentions the saved order, so it is rewritten whenever the order changes, not only when the menu loads.
  syncOrderingAlert=()=>{
  const orderingAlert=$('#ordering-alert');
  orderingAlert.hidden=!response.connection_error&&!browsingOnly&&!closed&&!paused;
  const savedBag=cart.length>0;
  orderingAlert.textContent=response.connection_error?'Live ordering is temporarily unavailable.'+(savedBag?' Your bag is saved.':''):closed?'Online pickup is currently closed.'+(savedBag?' Your bag stays saved.':''):paused?'New checkouts are paused.'+(savedBag?' Your bag stays saved.':'')+' Any secure payment page you already opened remains available until it expires.':'';
  if(browsingOnly && document.querySelector('#order-options .order-direct')){
   // The web order panel already explains where checkout takes place.
   orderingAlert.hidden = !savedBag && !response.connection_error;
   if (!orderingAlert.hidden) orderingAlert.textContent=(savedBag?'Your bag is saved here. ':'')+'Confirm prices and order directly from the deli.';
  }else if(browsingOnly){
   orderingAlert.textContent=(savedBag?'Your bag is saved here. ':'')+'For current prices and to place an order, use ';
   const link=document.createElement('a');link.href=officialOrderURL;link.target='_blank';link.rel='noopener';link.textContent='Weinberger’s ordering site';orderingAlert.append(link,'.');
  }
  };
  syncOrderingAlert();
  cart=cart.map(standardLine);usuals=usuals.map(u=>({...u,line:standardLine(u.line)}));
  renderMenu();renderBag();LunchTools.menuReady(response);
  if(initialItem){const id=initialItem;initialItem='';initialComparison=false;if(item(id))openProduct(id,null,'none',null,LunchTools.sharedRecipe(id));else{urlItem='';syncDiscoveryURL('replace');toast('That item is not on the menu right now.')}}else if(initialComparison){initialComparison=false;showComparison()}
 }catch(e){toast(e.message)}finally{refreshingMenu=false}
}
document.addEventListener('click',event=>{const button=event.target.closest('button[data-action="group-contribution"],button[data-action="leave-group"]');if(!button||button.disabled)return;if(button.dataset.action==='group-contribution')saveGroupContribution(button);else leaveGroup()},true);
document.addEventListener('click',event=>{const button=event.target.closest('button[data-action="save-notifications"]');if(button&&!button.disabled)saveNotifications(button)},true);
document.addEventListener('click',event=>{const button=event.target.closest('button[data-pickup-at]');if(!button||button.disabled)return;selectedPickupAt=button.dataset.pickupAt||null;checkout()},true);
document.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button||button.disabled)return;
 if(button.dataset.action==='show-more'){event.stopImmediatePropagation();showMoreItems();return}
 if(button.id==='clear-search'||button.dataset.ingredient!==undefined||button.dataset.category!==undefined||button.dataset.choice!==undefined||['menu','saved'].includes(button.dataset.view))resetVisibleItems();
},true);
document.addEventListener('input',event=>{if(['search','include-ingredients','exclude-ingredients','max-price'].includes(event.target.id))resetVisibleItems()},true);
document.addEventListener('change',event=>{if(event.target.id==='sort-menu')resetVisibleItems()},true);
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;if(b.dataset.usualSave!==undefined)return openSaveUsual(+b.dataset.usualSave);if(b.dataset.usualAdd)return addUsual(b.dataset.usualAdd);if(b.dataset.usualEdit){const entry=usuals.find(value=>value.id===b.dataset.usualEdit);if(entry)return openProduct(entry.line.menu_item_id,null,'push',entry.id);return}if(b.dataset.usualRename)return openRenameUsual(b.dataset.usualRename);if(b.dataset.usualDelete)return deleteUsual(b.dataset.usualDelete);if(b.dataset.compare)return toggleComparison(b.dataset.compare);if(b.dataset.ingredient){discoveryFilters.include=discoveryFilters.include===b.dataset.ingredient?'':b.dataset.ingredient;$('#include-ingredients').value=discoveryFilters.include;category='All';savedOnly=false;query='';$('#search').value='';renderMenu('push');return goMenu()}if(b.dataset.product)return openProduct(b.dataset.product);if(b.dataset.favorite){const id=b.dataset.favorite;favorites.has(id)?favorites.delete(id):favorites.add(id);save('wd-platform-favorites',[...favorites]);renderMenu();return toast(favorites.has(id)?'Saved for next time.':'Removed from saved.')}if(b.dataset.category){if(b.closest('.quick-ingredients')){discoveryFilters.include='';$('#include-ingredients').value=''}category=b.dataset.category;savedOnly=false;renderMenu('push');if(dialog.open&&dialog.dataset.view==='categories')goMenu();return}if(b.dataset.choice){category=b.dataset.choice;savedOnly=false;query='';$('#search').value='';renderMenu('push');return goMenu()}if(b.dataset.remove!==undefined)return removeCartLine(+b.dataset.remove);if(b.dataset.qty!==undefined){const index=Number(b.dataset.qty),line=cart[index];if(!line)return;if(line.quantity===1&&b.dataset.delta==='-1')return removeCartLine(index);line.quantity+=Number(b.dataset.delta);return bagSave()}if(b.dataset.edit!==undefined)return openProduct(cart[+b.dataset.edit].menu_item_id,+b.dataset.edit);if(b.dataset.status!==undefined)return showOrder(history[+b.dataset.status]);if(b.dataset.reorder!==undefined){return LunchTools.repeat(history[+b.dataset.reorder])}if(b.dataset.view){selectBottomNav(b.dataset.view);if(b.dataset.view==='visit')return visit();if(b.dataset.view==='orders')return orders();savedOnly=b.dataset.view==='saved';category='All';query='';$('#search').value='';renderMenu('push');return goMenu()}switch(b.dataset.action){case'compare':return showComparison();case'clear-compare':compared=[];return renderMenu('push');case'clear-filters':return clearDiscovery();case'reset-menu':category='All';query='';savedOnly=false;$('#search').value='';return clearDiscovery();case'clear-customization':return clearCustomization();case'categories':return showCategories();case'share-comparison':return shareComparison();case'share-item':return shareItem();case'usual-save-confirm':return saveUsual(+b.dataset.lineIndex);case'usual-rename-confirm':return renameUsual(b.dataset.usualId);case'undo-remove':return undoCartRemoval();case'close':return close();case'bag':return openBag();case'browse':return goMenu();case'official-order':return officialOrder();case'pending-order':return showOrder(pending);case'plus':activeQuantity=Math.min(20,activeQuantity+1);return updateProductPrice();case'minus':activeQuantity=Math.max(1,activeQuantity-1);return updateProductPrice();case'copy-lunch':return copyLunch(b);case'jump-recipe':{
 const section=dialog.querySelector('.keep-recipe');
 if(!section)return;
 section.open=true;section.querySelector('summary').focus({preventScroll:true});section.scrollIntoView({block:'center'});
 return;
}case'save-recipe':return addProduct(true);case'add':return addProduct();case'checkout':return checkout();case'change-pickup':return changePickupTime();case'start-payment':return startPayment(b);case'retry-attempt-save':return retryAttemptSave(b);case'retry-recovery-save':return retryRecoverySave(b);case'retry-payment':return submitCheckout(b);case'refresh-order':return showOrder(trackedOrder)}});
$('#include-ingredients').value=discoveryFilters.include;$('#exclude-ingredients').value=discoveryFilters.exclude;$('#max-price').value=discoveryFilters.max;$('#search').value=query;$('#sort-menu').value=sortMode;
for(const [selector,key] of [['#include-ingredients','include'],['#exclude-ingredients','exclude'],['#max-price','max']])$(selector).addEventListener('input',e=>{discoveryFilters[key]=e.target.value.trim();renderMenu()});
$('#sort-menu').addEventListener('change',e=>{sortMode=e.target.value;renderMenu('push')});
$('#search').addEventListener('input',queueSearchEvent);
dialog.addEventListener('input',e=>{if(e.target.classList.contains('modifier-count'))updateProductPrice();if(e.target.id==='customization-search')filterCustomization(e.target.value)});
$('#search').addEventListener('input',e=>{query=e.target.value.trim();renderMenu()});$('#clear-search').onclick=()=>{query='';$('#search').value='';renderMenu();$('#search').focus()};$('#bag-button').onclick=openBag;$('#mobile-bag').onclick=openBag;$('#start-order').onclick=goMenu;$('#help-choose').onclick=choose;dialog.addEventListener('change',e=>{if(!e.target.matches('.option-choice,.modifier-count'))return;const stale=$('#dialog-feedback');if(stale&&!stale.hidden){stale.hidden=true;stale.textContent=''}if(e.target.classList.contains('option-choice')&&e.target.checked){const group=activeProduct?.option_groups.find(g=>g.id===e.target.name);if(group?.selection_max===1)dialog.querySelectorAll(`[name="${CSS.escape(group.id)}"]`).forEach(other=>{if(other!==e.target)other.checked=false});reconcileIngredientChoice(e.target)}updateProductPrice()});dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}});window.addEventListener('storage',e=>{if(e.key==='wd-platform-favorites'){const values=read('wd-platform-favorites',[]);favorites=new Set(Array.isArray(values)?values:[]);renderMenu()}if(e.key===window.DeliUsuals?.storageKey){usuals=window.DeliUsuals.load();if(savedOnly)renderMenu()}if(e.key==='wd-platform-bag'){removedLine=null;const value=read('wd-platform-bag',[]);cart=Array.isArray(value)?value.map(standardLine):[];renderBag()}if(e.key==='wd-connected-orders-v1'){history=retainedHistory(read('wd-connected-orders-v1',[]))}if(e.key==='wd-pending-checkout-v1'){const value=read('wd-pending-checkout-v1',null);pending=value&&typeof value==='object'&&recordTime(value)>=recoveryCutoff()?value:null}if(e.key==='wd-checkout-attempt-v1'){const value=read('wd-checkout-attempt-v1',null);checkoutAttempt=value&&typeof value==='object'&&recordTime(value)>=recoveryCutoff()?value:null}refresh()});window.addEventListener('popstate',applyDiscoveryURL);window.addEventListener('focus',()=>{refresh();if(specificOrderRequested){const requested=privateOrderEntry(requestedOrderID);if(requested)showOrder(requested);return}if(pending)showOrder(pending)});
const groupBagObserver=new MutationObserver(decorateGroupBags);groupBagObserver.observe($('#bag-panel'),{childList:true,subtree:true});groupBagObserver.observe(dialog,{childList:true,subtree:true});
async function boot(){selectBottomNav();await refresh();decorateGroupBags();if(specificOrderRequested){const requested=privateOrderEntry(requestedOrderID);if(requested)return showOrder(requested);unavailableRequestedOrder();return}if(pending&&(checkoutReturnRequested||pending.status==='pending_payment'))showOrder(pending);else if(checkoutAttempt?.body)checkout();else LunchTools.arrive();if(location.hash==='#orders'&&!dialog.open)orders()}
boot();
// The menu service answers every request with the whole menu, so only ask often while live ordering can change
// what a guest may do. Otherwise check when the guest comes back to the tab, at most every ten minutes. A failed read is retried at the short interval.
let lastMenuCheck=Date.now();
setInterval(()=>{if(document.hidden)return;if(dialog.open&&dialog.dataset.view==='status'&&trackedOrder){showOrder(trackedOrder);return}const every=!lastMenuResponse||lastMenuResponse.connection_error||(Deli.connected&&Deli.config.checkout_enabled===true)?12000:600000;if(Date.now()-lastMenuCheck<every)return;lastMenuCheck=Date.now();refresh()},12000);
// Closing the sheet takes #orders back out of the address, so the same link opens it again next time.
dialog.addEventListener('close',()=>{if(location.hash==='#orders')window.history.replaceState(window.history.state,'',location.pathname+location.search)});
// Once the item sheet is scrolled its pinned title bar runs the full width (site.css).
dialog.addEventListener('scroll',()=>dialog.classList.toggle('is-scrolled',dialog.scrollTop>24),{passive:true});
dialog.addEventListener('close',()=>dialog.classList.remove('is-scrolled'));
// The More menu links to menu.html#orders from every page.
window.addEventListener('hashchange',()=>{if(location.hash==='#orders')orders()});
