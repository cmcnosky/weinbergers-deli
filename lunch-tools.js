'use strict';
// Use Grapevine wall time on every device. The published store schedule is a
// fallback for planning only. Pickup availability always comes from the kitchen.
window.LunchTools=(()=>{
 const zone='America/Chicago',days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const dayKey=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
 const timeKey=date=>date.toLocaleTimeString('en-GB',{timeZone:zone,hour12:false,hour:'2-digit',minute:'2-digit'});
 const today=()=>dayKey(),weekday=date=>new Date(date+'T12:00:00Z').getUTCDay();
 const dayName=d=>days[weekday(d)],nextDay=d=>new Date(Date.parse(d+'T12:00:00Z')+86400000).toISOString().slice(0,10);
 const clock=t=>`${+t.slice(0,2)%12||12}${t.endsWith(':00')?'':t.slice(2)} ${+t.slice(0,2)<12?'am':'pm'}`;
 const key='wd-lunch-by-1',shelf='wd-saved-lunches-1',stockKey='wd-restock-1';
 const wall=()=>today()+'T'+timeKey(new Date());
 let service={},targetValue='',draft,planReturn=false,sourceError='',menuVerified=false;
 const params=new URLSearchParams(location.search),counter=params.get('counter')==='1';
 let fragment=new URLSearchParams(location.hash.slice(1));
 function regularHours(w){return [[w===0?'11:00':'10:00',w>0&&w<5?'19:30':'20:30']]}
 function schedule(d){
  if(service.hours_approved&&service.service_hours)return service.service_hours[dayName(d).toLowerCase()]||[];
  return regularHours(weekday(d));
 }
 const showHours=times=>times.map(([a,b])=>clock(a)+'–'+clock(b)).join(', ')||'Closed';
 const hours=d=>showHours(schedule(d));
 const hoursText=()=>dayName(today()).slice(0,3)+' · '+hours(today());
 const target=()=>targetValue>wall()?targetValue:'';
 const targetLabel=()=>target()?dayName(target().slice(0,10)).slice(0,3)+' by '+clock(target().slice(-5)):'Plan pickup';
 const live=()=>!!(window.Deli?.checkoutAvailable&&service.accepting_orders&&service.checkout_enabled&&service.open_now!==false);
 const phone='<a href="tel:+18176705729">Call the deli</a>';
 const parts=(n)=>n===1?'1 item':n+' items';
 const qty=lines=>lines.reduce((n,line)=>n+line.quantity,0);
 function requestParams(lines){
  const count=Math.max(1,qty(lines)),complexity=Math.max(1,lines.reduce((n,line)=>n+line.quantity*(1+Math.min(4,Math.ceil((line.option_ids||[]).length/4))),0));
  const search=new URLSearchParams({item_count:count,complexity_units:complexity});
  if(target())search.set('date',target().slice(0,10));
  return search;
 }
 const available=response=>(response.slots||[]).filter(s=>s.available&&Date.parse(s.promised_at)>Date.now()).sort((a,b)=>Date.parse(a.promised_at)-Date.parse(b.promised_at));
 const meets=(s,deadline)=>{const date=new Date(s.promised_at);return dayKey(date)===deadline.slice(0,10)&&timeKey(date)<=deadline.slice(-5)};
 const matches=response=>available(response).filter(s=>meets(s,target()));
 function windows(response){
  if(!target())return '';
  const slots=matches(response),last=slots.at(-1);if(!last)discoveryEvent('pickup_miss');
  return `<div class="lunch-callout"><b>${esc(targetLabel())}</b><p>${last?'Latest time that fits':'No available time meets your target. Any later time below is an alternative.'}</p>${last?`<button class="primary" data-pickup-at="${esc(last.promised_at)}">Choose ${esc(pickupTimeLabel(last.promised_at))}</button>`:''}<button class="text-link" data-lunch="plan">Change target</button></div>`;
 }
 function pickSlots(response){
  const all=available(response);
  if(!target())return all.slice(0,9);
  const suitable=matches(response);
  return (suitable.length?suitable:all).slice(0,9);
 }
 function setTarget(value){
  targetValue=value;
  if(!save(key,value))toast('Your time is set for this visit only.');
  selectedPickupAt=undefined;
  if(checkoutAttempt&&!checkoutAttempt.body)saveCheckoutAttempt(null);
  renderBag();updateBar();
 }
 // With no target saved, start on a time that can still be chosen. Noon today used to be the default at every
 // hour, so from noon on the sheet opened on "That time has passed" with its button disabled.
 function firstChoice(){
  const now=wall(),day=today(),within=(date,time)=>schedule(date).some(([a,b])=>a<=time&&time<b);
  if(day+'T12:00'>now&&within(day,'12:00'))return [day,'12:00'];
  const [h,m]=now.slice(11).split(':').map(Number),soon=Math.ceil((h*60+m+30)/15)*15;
  const time=String(Math.floor(soon/60)).padStart(2,'0')+':'+String(soon%60).padStart(2,'0');
  if(soon<1440&&within(day,time))return [day,time];
  const next=nextDay(day);
  return [next,within(next,'12:00')?'12:00':schedule(next)[0]?.[0]||'12:00'];
 }
 function planner(){
  const [d,t]=target()?[target().slice(0,10),target().slice(-5)]:firstChoice();
  planReturn=dialog.open&&['bag','checkout'].includes(dialog.dataset.view);
  open(`<div class="modal-pad lunch-sheet">${head('I need lunch by')}<p>Choose a pickup deadline in Grapevine time.</p><form id="lunch-plan"><div class="lunch-fields"><label>Day<select name="day">${[today(),nextDay(today())].map(date=>`<option value="${date}" ${date===d?'selected':''}>${date===today()?'Today':'Tomorrow'}</option>`).join('')}</select></label><label>Time<input required type="time" name="time" value="${esc(t)}"></label></div><p id="plan-hours"></p><p id="plan-note" role="status"></p><button class="primary full" type="submit">Use this target</button>${target()?'<button type="button" class="text-link" data-lunch="clear">Clear target</button>':''}</form><p class="fine">${live()?'We check the whole bag against the kitchen’s pickup windows. Checkout confirms the time.':'This saves your target on this device. Confirm availability with the deli before you head over.'}</p>${phone} · <a href="visit.html#hours">Hours &amp; directions</a></div>`,'lunch-plan');
  const form=$('#lunch-plan');
  const check=()=>{
   const d=form.elements.day.value,t=form.elements.time.value;
   $('#plan-hours').textContent=(service.hours_approved?'Pickup hours':'Regular hours')+' · '+hours(d);
   const warning=!t?'Pick a time.':d+'T'+t<=wall()?'That time has passed. Choose a later time or tomorrow.':!schedule(d).some(([a,b])=>a<=t&&t<b)?'Choose a time within these hours.':'';
   $('#plan-note').textContent=warning;form.querySelector('[type=submit]').disabled=!!warning;
   return !warning;
  };
  form.addEventListener('input',check);form.addEventListener('change',check);check();
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(!check())return;
   setTarget(form.elements.day.value+'T'+form.elements.time.value);
   if(!live())return leavePlan();
   form.querySelector('[type=submit]').disabled=true;
   const goal=target(),fingerprint=cartFingerprint();
   $('#plan-note').textContent='Checking the kitchen schedule…';
   try{
    const response=await Deli.request('/pickup/slots?'+requestParams(cart));
    if(!form.isConnected||target()!==goal||fingerprint!==cartFingerprint())return;
    const last=matches(response).at(-1),next=available(response)[0];
    $('#plan-note').textContent=last?'Latest available pickup for '+parts(qty(cart)||1)+' · '+pickupTimeLabel(last.promised_at):next?'No time meets this target. Next pickup is '+pickupStamp(next.promised_at)+'.':'No pickup times are available that day.';
   }catch{if(form.isConnected)$('#plan-note').textContent='We couldn’t check the kitchen schedule. Your target is saved.'}
   finally{if(form.isConnected){form.querySelector('[type=submit]').disabled=false;if(!form.querySelector('[data-lunch=continue]'))form.insertAdjacentHTML('beforeend','<button type="button" class="secondary full" data-lunch="continue">Continue</button>')}}
  });
 }
 function leavePlan(){if(planReturn&&cart.length)openBag();else{close();toast(target()?'Pickup target saved. Confirm the time when ordering.':'Pickup target removed.')}}
 function updateBar(){
  const strip=document.getElementById('lunch-strip');if(!strip)return;
  const text=strip.querySelector('[data-hours]');
  if(text)text.textContent=hoursText();
  const by=strip.querySelector('[data-lunch=plan]');if(by)by.textContent=targetLabel();
  const count=strip.querySelector('[data-lunch=counter]');if(count)count.textContent=cart.length?'Show list · '+qty(cart):'My list';
  const saved=strip.querySelector('[data-lunch=library]');if(saved)saved.textContent=library().length?'Lunches · '+library().length:'My lunches';
 }
 function mount(){
  if($('#lunch-strip'))return;
  const bar=document.createElement('nav');bar.id='lunch-strip';bar.ariaLabel='Lunch planning';
  bar.innerHTML=counter?'<strong>At the counter</strong><button data-lunch="counter">My list</button><a href="menu.html">Exit</a>':'<button data-lunch="plan">Plan pickup</button><button data-lunch="library">My lunches</button><a href="menu.html?counter=1">Counter menu</a>';
  document.body.classList.toggle('counter-list',counter);
  if(document.body.classList.contains('ordering-app')){
   const link=bar.querySelector('a');
   link.href=location.pathname+(counter?'':'?counter=1');
  }
  if(counter){
   $('#section-title').textContent='Counter menu';
   const help=document.createElement('p');help.className='counter-note';help.textContent='Pick your food, then show your list to the person taking your order. Nothing is sent online.';
   $('.section-heading').after(bar,help);
  }else $('.section-heading').after(bar);
  setInterval(updateBar,60000);
 }
 function menuReady(response){
  service=response.ordering||{};menuVerified=!response.connection_error&&response.source!=='bundled';
  targetValue=read(key,'');
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(targetValue)||targetValue.slice(0,10)>nextDay(today()))targetValue='';
  document.querySelectorAll('#lunch-strip button[data-waiting]').forEach(button=>{button.disabled=false;delete button.dataset.waiting});
  mount();updateBar();
  if(!live()&&!window.Deli?.checkoutAvailable){
   $('#prep-label').textContent=hoursText();
   $('#prep-label').parentElement.classList.add('regular-hours');
  }
  if(menuVerified)watchChanges();
  if(live())showNext();
  const neon=service.neon_public||Deli.config.features?.neon_public;
  if(neon)window.dispatchEvent(new CustomEvent('deli-sign',{detail:neon}));
 }
 async function showNext(){
  try{
   const response=await Deli.request('/pickup/slots?item_count=1&complexity_units=1'),first=available(response)[0];
   if(live()&&first)$('#prep-label').textContent='1 item · '+pickupTimeLabel(first.promised_at);
  }catch{}
 }
 function guest(){
  const visit=document.querySelector('#hours h2');
  if(visit)visit.insertAdjacentHTML('afterend',`<div class="week-hours">${days.map((day,i)=>`<div ${i===weekday(today())?'aria-current="date"':''}><strong>${day}</strong><span>${showHours(regularHours(i))}</span></div>`).join('')}<small>Regular hours · <a href="https://weinbergersdeli.com/">Check with the deli</a> for holiday changes.</small></div>`);
  const home=document.querySelector('.home-counter-page .wd-header, .guest-header');
  if(!home||visit)return;
  home.insertAdjacentHTML('afterend','<nav id="lunch-strip" class="home-hours" aria-label="Hours and pickup"><a href="visit.html#hours" data-hours></a><a href="menu.html?plan=1">Plan pickup</a><a href="menu.html?counter=1">Counter menu</a></nav>');
  updateBar();setInterval(updateBar,60000);
  const root=window.WEINBERGERS_RUNTIME?.apiBaseUrl;
  if(root&&!location.hostname.endsWith('github.io'))fetch(root+'/config',{cache:'no-store'}).then(r=>r.json()).then(async r=>{
   service=r;updateBar();
   if(!service.checkout_enabled)return;
   const first=available(await (await fetch(root+'/pickup/slots?item_count=1&complexity_units=1',{cache:'no-store'})).json())[0];
   if(first)document.querySelector('#lunch-strip [data-hours]').textContent='Pickup for one · '+clock(timeKey(new Date(first.promised_at)));
  }).catch(()=>{});
 }
 // Portable links carry recipe data only. Never serialize a cart, receipt, or
 // checkout object directly. Reprice against this menu before accepting a line.
 function cleanLine(raw){
  if(!raw||typeof raw.menu_item_id!=='string'||!raw.menu_item_id||raw.menu_item_id.length>160||!Number.isInteger(raw.quantity)||raw.quantity<1||raw.quantity>20||!Array.isArray(raw.option_ids)||raw.option_ids.length>400||raw.option_ids.some(id=>typeof id!=='string'||id.length>200))throw Error('This recipe is incomplete. Ask for a new link.');
  return standardLine(DeliUsuals.copyLine(raw));
 }
 function lunch(raw){
  if(!raw||typeof raw.name!=='string'||!Array.isArray(raw.lines)||!raw.lines.length||raw.lines.length>100)throw Error('This lunch needs a new list of items.');
  const lines=raw.lines.map(cleanLine);
  if(qty(lines)>100)throw Error('For more than 100 items, please contact catering.');
  return {name:DeliUsuals.cleanName(raw.name)||'Lunch',lines};
 }
 function encode(payload){
  const bytes=new TextEncoder().encode(JSON.stringify(payload));
  if(bytes.length>5700)throw Error('That list is too long for a link. Share a smaller lunch.');
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 }
 function decode(raw){
  if(!raw||raw.length>7800||!/^[a-zA-Z0-9_-]+$/.test(raw))throw Error('Invalid recipe.');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(raw.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))));
 }
 function shareURL(value,single=false){
  const link=new URL('menu.html',document.baseURI);
  const lines=value.lines.map(l=>({...cleanLine(l),note:''}));
  if(single)link.searchParams.set('item',lines[0].menu_item_id);
  link.hash=single?'recipe='+encode(lines[0]):'lunch='+encode({name:'Shared lunch',lines});
  return link.href;
 }
 function recipeLink(){
  try{
   const ids=selectedOptionIDs();Deli.validateOptions(activeProduct,ids);
   return shareURL({lines:[{menu_item_id:activeProduct.id,quantity:activeQuantity,option_ids:ids}]},true);
  }catch(e){toast(e.message);return ''}
 }
 function consumeHash(){
  if(/^#(lunch|recipe)=/.test(location.hash))window.history.replaceState(window.history.state,'',location.pathname+location.search);
 }
 function sharedRecipe(id){
  if(!fragment.has('recipe'))return null;
  consumeHash();
  try{
   const line=cleanLine(decode(fragment.get('recipe')));
   if(line.menu_item_id!==id||lineNeedsReview(line))throw Error('Changed recipe');
   return line;
  }catch{sourceError='The shared choices are invalid or no longer available. Review the menu version instead.';return null}
 }
 function arrive(){
  if(sourceError){toast(sourceError);return}
  if(fragment.has('lunch')&&!params.has('item')){
   consumeHash();
   try{return review(lunch(decode(fragment.get('lunch'))))}
   catch{toast('Unable to open this lunch. Ask for a new link.');return}
  }
  if(!dialog.open&&(params.has('plan')||params.has('lunches'))){
   const here=new URL(location.href);here.searchParams.delete('plan');here.searchParams.delete('lunches');
   window.history.replaceState(window.history.state,'',here.pathname+here.search+here.hash);
  }
  if(!dialog.open&&params.get('plan')==='1')planner();
  else if(!dialog.open&&params.get('lunches')==='1')showLibrary();
 }
 function library(){
  const entries=read(shelf,[]);
  if(!Array.isArray(entries))return [];
  return entries.slice(0,20).flatMap(raw=>{try{return [lunch(raw)]}catch{return []}});
 }
 function bagActions(n){
  if(!n)return '';
  return `<div class="lunch-actions"><button data-lunch="counter">Show at counter</button><button data-lunch="save">Save lunch</button><button data-lunch="share">Share list</button>${counter?'':`<button data-lunch="plan">${esc(targetLabel())}</button>`}</div>${target()&&!counter?'<p class="fine">Pickup target only · Confirm when ordering.</p>':''}`;
 }
 function ticket(lines){
  return `<ol class="food-ticket">${lines.map(l=>{
   const p=item(l.menu_item_id),review=lineNeedsReview(l),reason=confirmationReason(lineState(l));
   const options=optionNames(l);
   return `<li><div><b>${l.quantity} × ${esc(p?.name||'Unavailable item')}</b><strong>${review?'Review':esc(lineTotalLabel(l))}</strong></div>${options?`<p>${esc(options)}</p>`:''}${l.note?`<p>Request · ${esc(l.note)}</p>`:''}${review?'<p class="attention">Unavailable or changed. Please choose again.</p>':reason?`<p class="attention">${esc(reason)}</p>`:''}</li>`;
  }).join('')}</ol>`;
 }
 function sheet(title,content,view='lunch'){
  open(`<div class="modal-pad lunch-sheet">${head(esc(title))}${content}</div>`,view);
 }
 function nameLunch(lines){
  try{draft=lunch({name:'Lunch',lines})}catch(e){return toast(e.message)}
  sheet('Save this lunch',`<form id="name-lunch"><label>Lunch name<input required maxlength="50" name="name" placeholder="Friday lunch" autocomplete="off"></label><p>${parts(qty(draft.lines))} · Saved on this device with your special requests. We’ll check prices each time you use it.</p><button class="primary full">Save lunch</button></form>${ticket(draft.lines)}`);
  $('#name-lunch').addEventListener('submit',e=>{
   e.preventDefault();const entries=library(),name=DeliUsuals.cleanName(e.target.elements.name.value);
   if(!name)return toast('Give your lunch a name.');
   if(entries.some(v=>v.name.toLowerCase()===name.toLowerCase()))return toast('You already have a lunch with this name. Choose another.');
   if(entries.length>=20)return toast('Remove one of your 20 saved lunches to make room.');
   if(!save(shelf,[{...draft,name},...entries]))return toast('Storage is unavailable. Your bag hasn’t changed.');
   updateBar();if(savedOnly)renderMenu();showLibrary();
  });
 }
 function savedMarkup(){
  const count=library().length;
  return count?`<section class="usuals-panel"><button class="secondary full" data-lunch="library">My lunches · ${count}</button></section>`:'';
 }
 function showLibrary(){
  const entries=library();
  sheet('My lunches',`<p>${entries.length?'Choose a lunch to review today’s prices and availability.':'Save a whole order from your bag, including sides, drinks, and special requests.'}</p>${entries.map((v,i)=>`<div class="lunch-entry"><button data-lunch="open" data-i="${i}"><strong>${esc(v.name)} ↗</strong><span>${parts(qty(v.lines))} · ${esc(v.lines.map(l=>item(l.menu_item_id)?.name||'Review item').join(', '))}</span></button><button class="text-link" data-lunch="delete" data-i="${i}" aria-label="Remove ${esc(v.name)}">Remove</button></div>`).join('')}${cart.length?'<button class="primary full" data-lunch="save">Save current bag</button>':'<button class="primary full" data-action="browse">Browse menu</button>'}<a class="secondary full" href="group.html">Plan a group lunch</a>${watchList()}<details class="remind"><summary>Weekly lunch reminder</summary><p>Choose when to open the menu. Add the file to your calendar. No order is placed.</p><div class="lunch-fields"><label>Day<select id="weekly-day">${days.map((d,i)=>`<option value="${i}" ${i===weekday(today())?'selected':''}>${d}</option>`).join('')}</select></label><label>Grapevine time<input type="time" id="weekly-time" value="11:00"></label></div><button class="secondary full" data-lunch="remind">Get calendar reminder</button></details>`);
 }
 function reminder(){
  const day=+$('#weekly-day').value,time=$('#weekly-time').value;
  if(!time)return toast('Choose a time for your reminder.');
  let date=today();while(weekday(date)!==day||date+'T'+time<=wall())date=nextDay(date);
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Weinbergers Deli//Lunch//EN','BEGIN:VEVENT','UID:'+Deli.uid('lunch-')+'@weinbergersdeli.com','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z'),'DTSTART;TZID=America/Chicago:'+date.replaceAll('-','')+'T'+time.replace(':','')+'00','DURATION:PT10M','RRULE:FREQ=WEEKLY','SUMMARY:Lunch at Weinberger’s Deli','URL:'+new URL('menu.html?lunches=1',document.baseURI).href,'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Choose lunch','TRIGGER:PT0M','END:VALARM','END:VEVENT','END:VCALENDAR',''];
  const a=document.createElement('a');a.download='Weinbergers-lunch.ics';a.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 function repeat(entry){
  try{review(lunch({name:'Order again',lines:entry.lines}))}catch{toast('This order can’t be repeated as saved. Choose from today’s menu.')}
 }
 function review(v){
  draft=v;
  const valid=v.lines.filter(l=>!lineNeedsReview(l)),missing=v.lines.length-valid.length;
  const subtotal=valid.every(l=>unit(l)!=null)?money(valid.reduce((n,l)=>n+unit(l)*l.quantity,0)):'Price to confirm';
  sheet(v.name,`<p>${cart.length?'Adds to your bag. Your current items will stay in it.':'Review the lunch before adding it to your bag.'}</p>${ticket(v.lines)}${missing?'<p>Changed items are excluded. Choose replacements from the menu.</p>':''}${valid.length?`<button class="primary full" data-lunch="add">Add ${parts(qty(valid))} · ${esc(subtotal)}</button>`:''}<button class="secondary full" data-action="browse">Browse menu</button>`,'lunch-review');
  const accepted=JSON.stringify(valid.map(l=>[l,unit(l),optionNames(l),item(l.menu_item_id).name,lineState(l).requiresConfirmation]));
  dialog.querySelector('[data-lunch=add]')?.addEventListener('click',e=>{
   const latest=v.lines.filter(l=>!lineNeedsReview(l));
   if(accepted!==JSON.stringify(latest.map(l=>[l,unit(l),optionNames(l),item(l.menu_item_id).name,lineState(l).requiresConfirmation]))){review(v);toast('The menu changed. Check the items again.');return}
   if(qty(cart)+qty(latest)>100)return toast('This would exceed 100 items. Please use catering.');
   e.currentTarget.disabled=true;cart.push(...latest);bagSave();openBag();
  });
 }
 function share(){
  let url;try{url=shareURL(lunch({name:'Lunch',lines:cart}))}catch(e){return toast(e.message)}
  sheet('Share your lunch',`<p>This link includes food, choices, and quantities only. Special requests and personal details stay here.</p><input readonly aria-label="Lunch link" id="lunch-link" value="${esc(url)}"><p id="copy-status" role="status">Select and copy this link.</p><button class="secondary full" data-action="bag">Back to bag</button>`);
  $('#lunch-link').select();const note=$('#copy-status');
  navigator.clipboard?.writeText(url).then(()=>note.textContent='Link copied.').catch(()=>{});
 }
 function counterView(){
  sheet('At the counter',`<p class="eyebrow">601 S MAIN STREET · ${parts(qty(cart))}</p>${cart.length?`<p>Show this list when you order. Check special requests, availability, and prices with the deli.</p>${ticket(cart)}<button class="secondary full" data-action="bag">Edit my order</button>`:'<p>Choose your sandwiches first, then show your list at the counter.</p>'}<button class="primary full" data-action="browse">Back to menu</button>`,'counter-ticket');
 }
 function delay(order,when){
  return `<div class="lunch-callout" role="status"><strong>Updated pickup · ${esc(when)}</strong><p>Originally ${esc(pickupStamp(order.original_promised_at))}</p>${order.latest_delay.reason?`<p>${esc(order.latest_delay.reason)}</p>`:''}${phone}</div>`;
 }
 function watches(){const list=read(stockKey,[]);return Array.isArray(list)?list.filter(id=>typeof id==='string'):[]}
 function stock(p){
  const options=(p.option_groups||[]).flatMap(g=>g.options||[]);
  const listed=new Map();
  const base=p.unavailable_ingredient_substitutes||{};
  for(const [key,ids] of Object.entries(base)){
   const from=options.find(o=>o.ingredient_id===key&&o.action==='omit');
   if(from)listed.set(key,`<p>${esc(from.name.replace(/^Without /i,''))} is out. Select “${esc(from.name)}” to leave it off.${ids.length?' Ask the deli about '+esc(ids.map(id=>id.replaceAll('-',' ')).join(', '))+'.':''}</p>`);
  }
  for(const from of options){
   if(!from.sold_out||!from.approved_substitute_ids?.length||listed.has(from.ingredient_id))continue;
   const names=from.approved_substitute_ids.map(id=>options.find(o=>o.ingredient_id===id&&!o.sold_out&&o.action!=='omit'&&o.ui_selectable!==false)).filter(Boolean).map(o=>o.name.replace(/^(Add |Bread: )/i,''));
   if(names.length)listed.set(from.ingredient_id,`<p>${esc(from.name.replace(/^(Add |Bread: )/i,''))} is out. Deli suggestions · ${esc(names.join(', '))}.</p>`);
  }
  const alternatives=listed.size?`<div class="lunch-callout">${[...listed.values()].join('')}<small>${p.sold_out?'Ask at the counter about alternatives.':'Review your choices below.'} Nothing is changed automatically.</small></div>`:'';
  if(!p.sold_out)return alternatives;
  return alternatives+`<div class="lunch-callout"><strong>Sold out</strong><p>We’ll check when you open this menu on this device.</p><button class="secondary" data-lunch="watch" data-id="${esc(p.id)}">${watches().includes(p.id)?'Stop checking':'Check for a return'}</button></div>`;
 }
 function watchList(){
  const list=watches().filter(id=>item(id));
  return list.length?`<h3>Back on the menu</h3>${list.map(id=>`<div class="lunch-entry"><button data-product="${esc(id)}">${esc(item(id).name)} · ${!menuVerified?'Check with deli':item(id).sold_out?'Sold out':'Available'}</button><button data-lunch="watch" data-id="${esc(id)}">Remove</button></div>`).join('')}`:'';
 }
 function watchChanges(){
  const returned=watches().filter(id=>item(id)&&!item(id).sold_out);
  const notices=read('wd-returned-1',[]);
  const fresh=returned.filter(id=>!Array.isArray(notices)||!notices.includes(id));
  if(fresh.length)toast('Back on the menu · '+fresh.map(id=>item(id).name).join(', '));
  if(fresh.length||notices?.length)save('wd-returned-1',returned);
 }
 if(!document.getElementById('products'))guest();
 else window.addEventListener('hashchange',()=>{
  if(!/^#(lunch|recipe)=/.test(location.hash)||specificOrderRequested||checkoutAttempt?.body||pending)return;
  fragment=new URLSearchParams(location.hash.slice(1));
  const id=new URLSearchParams(location.search).get('item');
  if(id&&item(id)&&fragment.has('recipe')){
   const line=sharedRecipe(id);if(line)openProduct(id,null,'none',null,line);else toast(sourceError);
  }else if(fragment.has('lunch')){consumeHash();try{review(lunch(decode(fragment.get('lunch'))))}catch{toast('Unable to open this lunch. Ask for a new link.')}}
 });
 if(document.getElementById('products'))document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-lunch]');if(!b||b.disabled)return;
  const i=Number(b.dataset.i),id=b.dataset.id;
  switch(b.dataset.lunch){
   case 'plan':return planner();
   case 'clear':setTarget('');return leavePlan();
   case 'continue':return leavePlan();
   case 'library':return showLibrary();
   case 'counter':return counterView();
   case 'save':return nameLunch(cart);
   case 'receipt':return nameLunch(history.find(h=>h.id===id)?.lines);
   case 'open':{const v=library()[i];return v?review(v):showLibrary()}
   case 'share':return share();
   case 'delete':{
    const entries=library();if(!entries[i])return showLibrary();
    if(!confirm('Remove “'+entries[i].name+'” from this device?'))return;
    entries.splice(i,1);if(!save(shelf,entries))return toast('Couldn’t remove the lunch.');updateBar();if(savedOnly)renderMenu();return showLibrary()
   }
   case 'watch':{
    const list=new Set(watches());list.has(id)?list.delete(id):list.add(id);
    if(!save(stockKey,[...list]))return toast('Couldn’t save this preference.');
    if(dialog.dataset.view==='product')b.textContent=list.has(id)?'Stop checking':'Check for a return';else showLibrary();
    return
   }
   case 'remind':return reminder();
  }
 });
 // The planning row does not depend on the menu, so it goes on the page as soon as the page is parsed. Arriving
  // with the menu, it pushed the whole list down a row a second or two after the page first appeared.
  // Drawn before the menu arrives so the page does not jump; its buttons wait for the menu, because the sheets they open need it.
  const mountEarly=()=>{if(document.querySelector('#menu > .section-heading')&&!document.getElementById('lunch-strip'))try{targetValue=read(key,'');if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(targetValue)||targetValue.slice(0,10)>nextDay(today()))targetValue='';mount();updateBar();document.querySelectorAll('#lunch-strip button:not([disabled])').forEach(button=>{button.disabled=true;button.dataset.waiting=''})}catch{}};
  // Deferred scripts run before DOMContentLoaded; waiting for it means the page's other scripts (and their helpers) exist.
  if(document.readyState==='complete')mountEarly();else document.addEventListener('DOMContentLoaded',mountEarly,{once:true});
  return {target,targetLabel,updateBar,menuReady,arrive,sharedRecipe,recipeLink,pickSlots,windows,bagActions,savedMarkup,repeat,stock,delay};
})();
