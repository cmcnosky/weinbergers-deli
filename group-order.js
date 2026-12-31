'use strict';

(function(){
 const $=selector=>document.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character])),money=cents=>'$'+(Number(cents||0)/100).toFixed(2);
 const stateKey='wd-group-order-access-v1',draftKey='wd-group-order-draft-v1',contextKey='wd-group-context-v1',attemptKey='wd-group-checkout-attempt-v1',planKey='wd-group-plans-v2',localPlanKey='wd-local-group-plan-v2';
 let access=read(stateKey,null),invite=null,current=null,products=new Map();

 function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
 function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
 function notice(message,error=false){const target=$('#group-notice');target.textContent=message;target.classList.toggle('error',error);target.hidden=false;if(message)revealNotice(target)}
 // A notice that answers something the guest just did must be seen: bring it into view, and take focus if the
 // control that had it is gone. Notices shown while the page loads stay where they are.
 function revealNotice(target){
  if(!navigator.userActivation?.isActive)return;
  requestAnimationFrame(()=>{
   if(target.hidden||!target.textContent)return;
   const box=target.getBoundingClientRect();
   if(box.top<0||box.bottom>innerHeight)target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
   const active=document.activeElement;
   if(!active||active===document.body||!active.getClientRects().length){target.tabIndex=-1;target.focus({preventScroll:true})}
  });
 }
 // A problem with one field is reported at that field, the way the browser reports a missing required one: it takes
 // focus, comes into view and shows the message. The message clears as soon as anything in the form changes, because
 // the fix may be in another field.
 function fieldProblem(field,message){
  $('#group-notice').hidden=true;
  field.setCustomValidity(message);
  const clear=()=>{field.setCustomValidity('');field.form.removeEventListener('input',clear);field.form.removeEventListener('change',clear)};
  field.form.addEventListener('input',clear);field.form.addEventListener('change',clear);
  field.reportValidity();
 }
 function copyLink(field,report,success){field.select();const fallback=()=>report('Link selected. Copy it to save or share privately.');try{const result=navigator.clipboard?.writeText(field.value);if(!result||typeof result.then!=='function'){fallback();return Promise.resolve(false)}return result.then(()=>{report(success);return true}).catch(()=>{fallback();return false})}catch{fallback();return Promise.resolve(false)}}
 function copyFeedback(message){const target=$('#group-copy-feedback');if(target){target.textContent=message;target.hidden=false}}
 async function copyInvitation(text){try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);copyFeedback('Invitation message copied. Paste it into a text, email, or team chat.');return}}catch{}const field=document.createElement('textarea');field.value=text;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.append(field);field.select();try{document.execCommand?.('copy');copyFeedback('Invitation message copied. Paste it into a text, email, or team chat.')}catch{copyFeedback('Could not copy automatically. Copy the invitation link above.',true)}finally{field.remove()}}
 function validToken(value){return typeof value==='string'&&value.length>=16&&value.length<=512&&!/[\s?#&]/.test(value)}
 function validID(value){return typeof value==='string'&&/^[A-Za-z0-9_-]{4,80}$/.test(value)}
 function dateLabel(value){if(!value)return'';const date=new Date(value);return Number.isNaN(date.valueOf())?'':date.toLocaleString([],{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
 function cleanRoster(value){return [...new Set(String(value||'').split(/\r?\n/).map(name=>name.trim()).filter(Boolean).slice(0,100))]}
 function planFromData(data){const expected=Math.max(0,Math.min(100,Number.parseInt(data.expected_people||'0',10)||0)),budget=Math.max(0,Math.round((Number.parseFloat(data.budget_per_person||'0')||0)*100));return{expected_people:expected,budget_per_person_cents:budget,recurrence:data.recurrence==='weekly'?'weekly':'once',roster:cleanRoster(data.roster)}}
 function plans(){const value=read(planKey,{});return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}
 function savePlan(id,plan){if(!validID(id))return false;const all=plans();all[id]={...plan,saved_at:new Date().toISOString()};return write(planKey,all)}
 function currentPlan(id){return plans()[id]||planFromData(read(draftKey,{}))}
 function unicodeBase64(value){const bytes=new TextEncoder().encode(value),chunk=0x8000;let binary='';for(let index=0;index<bytes.length;index+=chunk)binary+=String.fromCharCode(...bytes.subarray(index,index+chunk));return btoa(binary).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')}
 function lunchReviewURL(participants){const lines=(participants||[]).flatMap(person=>(person.items||[]).map(line=>({menu_item_id:line.menu_item_id,quantity:Math.max(1,Math.min(20,Number(line.quantity)||1)),option_ids:Array.isArray(line.option_ids)?line.option_ids.filter(validID):[],...(String(line.note||'').trim()?{note:String(line.note).trim().slice(0,180)}:{})}))).filter(line=>validID(line.menu_item_id));if(!lines.length)return'';return`menu.html#lunch=${unicodeBase64(JSON.stringify({name:String(current?.name||'Group lunch').slice(0,120),lines}))}`}
 function decodeSharedPayload(value){if(typeof value!=='string'||value.length<4||value.length>20000||!/^[A-Za-z0-9_-]+$/.test(value))throw new Error('That sandwich link is not valid.');const padded=value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4);let bytes;try{bytes=Uint8Array.from(atob(padded),character=>character.charCodeAt(0))}catch{throw new Error('That sandwich link is not valid.')}let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw new Error('That sandwich link is not valid.')}try{return JSON.parse(text)}catch{throw new Error('That sandwich link is not valid.')}}
 function cleanSharedLine(line){if(!line||typeof line!=='object'||Array.isArray(line)||!validID(line.menu_item_id))throw new Error('That link does not contain a valid sandwich.');const quantity=Number(line.quantity??1);if(!Number.isInteger(quantity)||quantity<1||quantity>20)throw new Error('That sandwich quantity is outside the supported range.');if(!Array.isArray(line.option_ids)||line.option_ids.length>120||line.option_ids.some(id=>!validID(id)))throw new Error('That link contains an invalid sandwich choice.');const note=String(line.note||'').trim();if(note.length>180)throw new Error('That sandwich request is too long.');return{menu_item_id:line.menu_item_id,quantity,option_ids:[...line.option_ids],...(note?{note}:{})}}
 function sharedLunchLines(value){let url;try{url=new URL(String(value||'').trim(),location.href)}catch{throw new Error('Paste a sandwich link from this menu.')}const menuURL=new URL('menu.html',location.href);if(url.origin!==location.origin||url.pathname!==menuURL.pathname)throw new Error('Use a sandwich or lunch link from this Weinberger’s menu.');const fragment=new URLSearchParams(url.hash.slice(1)),recipe=fragment.get('recipe'),lunch=fragment.get('lunch');if(Boolean(recipe)===Boolean(lunch))throw new Error('Paste one shared sandwich or lunch link.');if(recipe){const line=cleanSharedLine(decodeSharedPayload(recipe));if(url.searchParams.get('item')!==line.menu_item_id)throw new Error('The sandwich link does not match its menu item.');return[line]}const payload=decodeSharedPayload(lunch);if(!payload||typeof payload!=='object'||!Array.isArray(payload.lines)||!payload.lines.length||payload.lines.length>50)throw new Error('That lunch link does not contain a supported list.');return payload.lines.map(cleanSharedLine)}
 function bagLabelsMarkup(participants){return(participants||[]).filter(person=>(person.items||[]).length).map(person=>`<article class="bag-label"><h3>${esc(person.display_name||'Participant')}</h3>${(person.items||[]).map(line=>`<p><strong>${Number(line.quantity||1)} × ${esc(lineName(line))}</strong>${lineChoices(line)?`<br>${esc(lineChoices(line))}`:''}${String(line.note||'').trim()?`<br>Request: ${esc(String(line.note).trim())}`:''}</p>`).join('')}</article>`).join('')}
 function organizerInviteText(group,share,plan){const lines=[`${group.name||'Weinberger’s group lunch'}`,`Add and name your sandwich by ${dateLabel(group.deadline_at)||'the organizer’s deadline'}.`];if(group.requested_pickup_at)lines.push(`Requested pickup: ${dateLabel(group.requested_pickup_at)} (the deli still confirms timing).`);if(plan.budget_per_person_cents)lines.push(`Organizer’s guide: ${money(plan.budget_per_person_cents)} per person.`);lines.push(share);return lines.filter(Boolean).join('\n')}
 function downloadCalendar(group,weekly){const deadline=new Date(group.deadline_at);if(Number.isNaN(deadline.valueOf()))return notice('Set a valid deadline before adding a calendar reminder.',true);const pad=value=>String(value).padStart(2,'0'),stamp=date=>`${date.getUTCFullYear()}${pad(date.getUTCMonth()+1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`,escapeICS=value=>String(value||'').replaceAll('\\','\\\\').replaceAll(';','\\;').replaceAll(',','\\,').replace(/\r?\n/g,'\\n'),lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Weinbergers Deli//Group Lunch//EN','BEGIN:VEVENT',`UID:${groupID(group)}@weinbergers-deli`,`DTSTAMP:${stamp(new Date())}`,`DTSTART:${stamp(deadline)}`,`SUMMARY:${escapeICS(`${group.name||'Group lunch'} choices due`)}`,`DESCRIPTION:${escapeICS('Finish your sandwich choice and send it to the organizer.')}`];if(weekly)lines.push('RRULE:FREQ=WEEKLY');lines.push('END:VEVENT','END:VCALENDAR');const blob=new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='weinbergers-group-lunch.ics';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 function briefFeedback(message,error=false){const target=$('#group-brief-feedback');if(!target)return;target.textContent=message;target.classList.toggle('error',error);target.hidden=!message}
 function briefDateLabel(date){const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'Local time',minutes=-date.getTimezoneOffset(),sign=minutes>=0?'+':'-',absolute=Math.abs(minutes),offset=`UTC${sign}${String(Math.floor(absolute/60)).padStart(2,'0')}:${String(absolute%60).padStart(2,'0')}`,local=date.toLocaleString([],{weekday:'short',year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});return`${local} — ${zone} (${offset})`}
 function briefDate(value){if(!value)return{date:null,label:'Not set'};const date=new Date(value);return Number.isNaN(date.valueOf())?{date:null,label:'Needs review'}:{date,label:briefDateLabel(date)}}
 function buildGroupBrief(form){
  const data=Object.fromEntries(new FormData(form)),name=String(data.name||'').trim(),organizer=String(data.organizer_name||'').trim(),deadline=briefDate(data.deadline_at),pickup=briefDate(data.requested_pickup_at),warnings=[];
  if(data.deadline_at&&!deadline.date)warnings.push('Check the contribution deadline.');
  else if(deadline.date&&deadline.date<=new Date())warnings.push('The contribution deadline is not in the future.');
  if(data.requested_pickup_at&&!pickup.date)warnings.push('Check the requested pickup time.');
  else if(pickup.date&&deadline.date&&pickup.date<=deadline.date)warnings.push('Requested pickup is not after the contribution deadline.');
  const expected=Math.max(0,Math.min(100,Number.parseInt(data.expected_people||'0',10)||0)),budget=Math.max(0,Math.round((Number.parseFloat(data.budget_per_person||'0')||0)*100)),recurrence=data.recurrence==='weekly'?'weekly':'once',roster=[...new Set(String(data.roster||'').split(/\r?\n/).map(value=>value.trim()).filter(Boolean).slice(0,100))],lines=['WEINBERGER’S GROUP LUNCH','Group: '+(name||'Not set'),'Organizer: '+(organizer||'Not set'),'Contributions close: '+deadline.label,'Requested pickup: '+pickup.label+(pickup.date?' (requested, not confirmed)':'')];
  if(expected)lines.push('Expected people: '+expected);
  if(budget)lines.push('Organizer’s guide: $'+(budget/100).toFixed(2)+' per person');
  if(recurrence==='weekly')lines.push('Plan: Weekly');
  if(roster.length)lines.push('Waiting for: '+roster.join(', '));
  if(warnings.length)lines.push('',...warnings.map(value=>'Check: '+value));
  lines.push('','Planning brief only — copying or sharing this brief does not create an invitation or order or send anything to the deli.','Weinberger’s Deli · 601 S Main Street, Grapevine, TX 76051 · (817) 670-5729');
  return{text:lines.join('\n'),ready:Boolean(name||organizer||data.deadline_at||data.requested_pickup_at)};
 }
 function updateGroupBrief(){
  const form=$('#create-group-form'),field=$('#group-brief-text');if(!form||!field)return;const brief=buildGroupBrief(form);field.value=brief.text;
  document.querySelectorAll('[data-group-action="copy-brief"],[data-group-action="share-brief"]').forEach(button=>{button.disabled=!brief.ready});briefFeedback('');
 }
 async function copyBrief(field){
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(field.value);briefFeedback('Brief copied. Paste it into a text, email or notes app. Copying did not send anything to the deli.');return}}
  catch{}
  field.focus();field.select();field.setSelectionRange?.(0,field.value.length);
  try{if(document.execCommand?.('copy')){briefFeedback('Brief copied. Paste it into a text, email or notes app. Copying did not send anything to the deli.');return}}catch{}
  briefFeedback('The brief is selected. Copy it with your browser or keyboard. Selecting it did not send anything.',true);
 }
 async function shareBrief(field){
  if(typeof navigator.share!=='function')return copyBrief(field);
  try{await navigator.share({title:'Weinberger’s group lunch brief',text:field.value});briefFeedback('Share choices closed. This page cannot confirm delivery.');}
  catch(error){if(error?.name==='AbortError')briefFeedback('Sharing canceled. Nothing was sent by this page.');else briefFeedback('Could not open your share choices. Copy the brief instead.',true)}
 }
 function initGroupBrief(){
  const form=$('#create-group-form'),share=$('[data-group-action="share-brief"]');if(!form)return;if(share)share.hidden=typeof navigator.share!=='function';form.addEventListener('input',updateGroupBrief);form.addEventListener('change',updateGroupBrief);updateGroupBrief();
 }
 function groupID(group){return group?.id||group?.group_id}
 function lineName(line){return line?.name||products.get(line?.menu_item_id)?.name||'Menu item'}
 function lineChoices(line){
  if(Array.isArray(line?.option_names)&&line.option_names.length)return line.option_names.join(', ');
  const options=(products.get(line?.menu_item_id)?.option_groups||[]).flatMap(group=>group.options||[]),counts=new Map();for(const id of line?.option_ids||[])counts.set(id,(counts.get(id)||0)+1);
  return[...counts].map(([id,count])=>{const option=options.find(value=>value.id===id);return option?(count>1?count+' × ':'')+option.name:''}).filter(Boolean).join(', ');
 }
 function contributionLine(line){const choices=lineChoices(line),note=String(line?.note||'').trim();return`<li><strong>${Number(line?.quantity||0)} × ${esc(lineName(line))}</strong>${choices?`<span>${esc(choices)}</span>`:''}${note?`<span>Request: ${esc(note)}</span>`:''}</li>`}
 function hasPrivateOrderAccess(orderID){const pending=read('wd-pending-checkout-v1',null),history=read('wd-connected-orders-v1',[]);return Boolean(orderID&&((pending?.id===orderID&&pending?.token)||(Array.isArray(history)&&history.some(entry=>entry?.id===orderID&&entry?.token))))}
 function clearFragment(){if(location.hash)history.replaceState(null,'',location.pathname+location.search)}

 function consumeInvite(){
  const params=new URLSearchParams(location.hash.slice(1)),id=params.get('group'),token=params.get('invite');
  if(validID(id)&&validToken(token))invite={group_id:id,token};
  clearFragment();
 }

 function connected(){return Deli.connected&&Deli.apiRoot}
 function safeCheckoutURL(value){if(typeof value!=='string')return'';try{const url=new URL(value,location.href),loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname),stripe=url.protocol==='https:'&&url.hostname==='checkout.stripe.com';return !url.username&&!url.password&&(stripe||loopback&&['http:','https:'].includes(url.protocol))?url.href:''}catch{return''}}
 function persistOrderRecovery(response,attempt,body){
  if(!response.order_id||!response.lookup_token)return false;
  const entry={id:response.order_id,token:response.lookup_token,checkout_url:safeCheckoutURL(response.checkout_url),checkout_expires_at:response.checkout_expires_at,payment_status:response.payment_status,status:response.status,lines:attempt.quote.items||[],time:new Date().toISOString(),total:attempt.quote.total_cents,pickup_name:body.pickup_name,email:body.email||'',phone:body.phone||''};
  if(!write('wd-pending-checkout-v1',entry)||read('wd-pending-checkout-v1',null)?.token!==entry.token)return false;
  const history=read('wd-connected-orders-v1',[]),next=[entry,...(Array.isArray(history)?history:[]).filter(item=>item?.id!==entry.id)].slice(0,50);write('wd-connected-orders-v1',next);return true;
 }
 function saveDraft(form){
  const data=Object.fromEntries(new FormData(form));if(write(draftKey,data))notice('Saved on this device. It has not been sent or turned into an invitation. To copy the lunch brief, choose Edit plan details. You can also call the deli or use its ordering site.');else notice('This browser could not save the plan. Nothing was sent. Copy the lunch brief now, use the current ordering site, or call the deli.',true);
  if(read(draftKey,null)!==null){const prior=read(localPlanKey,null),local={id:'local_plan',name:String(data.name||'Group lunch').trim().slice(0,120),organizer_name:String(data.organizer_name||'').trim().slice(0,100),deadline_at:data.deadline_at||null,requested_pickup_at:data.requested_pickup_at||null,planning:planFromData(data),participants:Array.isArray(prior?.participants)?prior.participants:[],updated_at:new Date().toISOString()};if(write(localPlanKey,local))showLocalOrganizer(local);else notice('The brief was saved, but this browser could not open the local sandwich collector. Nothing was sent.',true)}
 }

 function showJoin(){
  $('#join-panel').hidden=false;$('#create-panel').hidden=true;$('#dashboard').hidden=true;
  $('#join-group-form [name="display_name"]')?.focus();
 }

 function showOrganizer(group){
  current=group;const id=groupID(group),deadline=dateLabel(group.deadline_at),pickup=dateLabel(group.requested_pickup_at),participants=group.participants||[],savedAttempt=read(attemptKey,null),sameAttempt=savedAttempt?.group_id===id,plan=currentPlan(id);
  $('#create-panel').hidden=true;$('#join-panel').hidden=true;$('#dashboard').hidden=false;
  const share=access?.invite_token?`${location.origin}${location.pathname}#group=${encodeURIComponent(id)}&invite=${encodeURIComponent(access.invite_token)}`:'',inviteText=share?organizerInviteText(group,share,plan):'',reviewURL=lunchReviewURL(participants),participantNames=new Set(participants.map(person=>String(person.display_name||'').trim().toLocaleLowerCase())),waiting=plan.roster.filter(name=>!participantNames.has(name.toLocaleLowerCase())),expected=Math.max(plan.roster.length,plan.expected_people,participants.length),progress=expected?Math.min(100,Math.round(participants.length/expected*100)):0;
  const labels=bagLabelsMarkup(participants);
  $('#dashboard').innerHTML=`<div class="expansion-panel group-summary"><p class="expansion-kicker">GROUP LUNCH</p><h2>${esc(group.name||'Group order')}</h2><dl><div><dt>Organizer</dt><dd>${esc(group.organizer_name||'')}</dd></div><div><dt>Contributions close</dt><dd>${esc(deadline||'Set by organizer')}</dd></div><div><dt>Requested pickup</dt><dd>${esc(pickup||'First available')}</dd></div><div><dt>Status</dt><dd>${esc(String(group.status||'open').replaceAll('_',' '))}</dd></div>${plan.budget_per_person_cents?`<div><dt>Per-person guide</dt><dd>${money(plan.budget_per_person_cents)}</dd></div>`:''}${plan.recurrence==='weekly'?'<div><dt>Schedule</dt><dd>Weekly</dd></div>':''}</dl>${share?`<label for="group-share">Private invitation</label><div class="copy-row"><input id="group-share" value="${esc(share)}" readonly><button class="expansion-secondary" data-group-action="copy">Copy link</button></div><p class="group-invite-preview">${esc(inviteText)}</p><div class="group-command-bar"><button class="expansion-secondary" data-group-action="copy-message">Copy invitation message</button><button class="expansion-secondary" data-group-action="calendar">Add ${plan.recurrence==='weekly'?'weekly ':''}deadline reminder</button></div><p class="form-help">Anyone with this link can join this lunch. The invitation contains private group access, so send it only to the people ordering.</p><p id="group-copy-feedback" class="form-help" role="status" aria-live="polite" hidden></p>`:''}${expected?`<section class="group-progress" aria-label="Response progress"><strong>${participants.length} of ${expected} responded</strong><div class="group-progress__meter" aria-hidden="true"><span data-progress="${progress}"></span></div>${waiting.length?`<p>Still waiting for</p><ul>${waiting.map(name=>`<li>${esc(name)}</li>`).join('')}</ul>`:`<p>${participants.length>=expected?'Everyone expected has responded.':'Share the invitation when you are ready.'}</p>`}</section>`:''}</div><section class="expansion-panel"><div class="panel-heading"><div><p class="expansion-kicker">CONTRIBUTIONS</p><h2>${participants.length} ${participants.length===1?'PERSON':'PEOPLE'}</h2></div><button class="expansion-secondary" data-group-action="refresh">Refresh</button></div>${participants.length?participants.map(person=>`<article class="participant"><div><h3>${esc(person.display_name||'Participant')}</h3><p>${(count=>count+(count===1?' item':' items'))((person.items||[]).reduce((sum,line)=>sum+Number(line.quantity||0),0))}</p></div><ul>${(person.items||[]).map(contributionLine).join('')||'<li>Nothing added yet</li>'}</ul></article>`).join(''):'<p>No one has added a sandwich yet. Send the private invitation link when you are ready.</p>'}<div class="group-command-bar">${reviewURL?`<a class="expansion-secondary" href="${esc(reviewURL)}">Review combined lunch in the menu</a>`:''}${labels?'<button class="expansion-secondary" data-group-action="print-labels">Print named bag labels</button>':''}</div>${reviewURL?'<p class="group-dashboard-help">The menu review rechecks current items, choices, prices, and availability before anything can be added to a bag.</p>':''}${group.status==='open'?'<button class="expansion-primary full" data-group-action="quote">Close contributions and review total</button>':group.status==='quoted'&&sameAttempt&&!savedAttempt.quote?'<button class="expansion-primary full" data-group-action="quote">Recover finalized total</button>':''}</section><section class="expansion-panel bag-labels" aria-label="Named bag labels"><h2 class="group-print-heading">${esc(group.name||'Group lunch')} · bag labels</h2><div class="bag-label-grid">${labels}</div></section><section class="expansion-panel" id="group-checkout" hidden></section>`;
  if(group.payment||!['open','quoted'].includes(group.status))paymentPanel(group);else if(sameAttempt&&savedAttempt.quote)checkoutPanel(savedAttempt.quote);
 }

 function showLocalOrganizer(group){
  current=group;const participants=Array.isArray(group.participants)?group.participants:[],plan=group.planning||planFromData(group),roster=plan.roster||[],names=new Set(participants.map(person=>String(person.display_name||'').trim().toLocaleLowerCase())),waiting=roster.filter(name=>!names.has(name.toLocaleLowerCase())),expected=Math.max(roster.length,plan.expected_people||0,participants.length),progress=expected?Math.min(100,Math.round(participants.length/expected*100)):0,reviewURL=lunchReviewURL(participants),labels=bagLabelsMarkup(participants);
  $('#create-panel').hidden=true;$('#join-panel').hidden=true;$('#dashboard').hidden=false;
  $('#dashboard').innerHTML=`<section class="expansion-panel group-summary"><p class="expansion-kicker">SAVED ON THIS DEVICE</p><h2>${esc(group.name||'Group lunch')}</h2><dl><div><dt>Organizer</dt><dd>${esc(group.organizer_name||'')}</dd></div><div><dt>Contributions close</dt><dd>${esc(dateLabel(group.deadline_at)||'Not set')}</dd></div><div><dt>Requested pickup</dt><dd>${esc(dateLabel(group.requested_pickup_at)||'Not set')}</dd></div>${plan.budget_per_person_cents?`<div><dt>Per-person guide</dt><dd>${money(plan.budget_per_person_cents)}</dd></div>`:''}</dl><p class="local-plan-boundary"><strong>This is a planning list.</strong> It has not created an invitation, sent an order, reserved a pickup time, or contacted the deli.</p>${expected?`<section class="group-progress" aria-label="Local response progress"><strong>${participants.length} of ${expected} choices collected</strong><div class="group-progress__meter" aria-hidden="true"><span data-progress="${progress}"></span></div>${waiting.length?`<p>Still waiting for</p><ul>${waiting.map(name=>`<li>${esc(name)}</li>`).join('')}</ul>`:'<p>Everyone expected has a saved choice.</p>'}</section>`:''}<div class="group-command-bar"><button class="expansion-secondary" data-group-action="edit-local">Edit plan details</button><button class="expansion-secondary" data-group-action="calendar-local">Add ${plan.recurrence==='weekly'?'weekly ':''}deadline reminder</button></div></section><section class="expansion-panel"><div class="panel-heading"><div><p class="expansion-kicker">COLLECT THE LUNCH</p><h2>${participants.length} ${participants.length===1?'PERSON':'PEOPLE'}</h2></div></div><details class="local-contribution" ${participants.length?'':'open'}><summary>Add somebody’s sandwich</summary><div class="local-contribution__steps"><a class="expansion-secondary" href="menu.html">Open the menu and build a sandwich</a><p>Use <strong>Copy sandwich link</strong> in the menu. Return here, enter the person’s name, and paste the link. A shared lunch link works too.</p></div><form class="expansion-form" id="local-contribution-form"><label>Person’s name<input autocomplete="name" maxlength="80" name="display_name" required></label><label>Sandwich or lunch link<input inputmode="url" maxlength="22000" name="shared_link" placeholder="Paste the menu link" required></label><button class="expansion-primary" type="submit">Save this person’s choices</button><p class="form-help">Saving the same name again replaces that person’s local choices. The link is checked locally and is not opened or sent anywhere.</p></form></details>${participants.length?participants.map((person,index)=>`<article class="participant local-participant"><div><h3>${esc(person.display_name||'Participant')}</h3><p>${(count=>count+(count===1?' item':' items'))((person.items||[]).reduce((sum,line)=>sum+Number(line.quantity||0),0))}</p></div><ul>${(person.items||[]).map(contributionLine).join('')}</ul><button class="text-link" data-group-action="remove-local" data-local-index="${index}">Remove from this plan</button></article>`).join(''):'<p class="local-empty">No sandwich links have been collected yet.</p>'}<div class="group-command-bar">${reviewURL?`<a class="expansion-secondary" href="${esc(reviewURL)}">Review combined lunch in the menu</a>`:''}${labels?'<button class="expansion-secondary" data-group-action="print-labels">Print named bag labels</button>':''}</div>${reviewURL?'<p class="group-dashboard-help">The combined review rechecks current menu items, choices, prices, and availability. It does not place an order.</p>':''}</section><section class="expansion-panel bag-labels" aria-label="Named bag labels"><h2 class="group-print-heading">${esc(group.name||'Group lunch')} · bag labels</h2><div class="bag-label-grid">${labels}</div></section>`;
 }

 function saveLocalContribution(form){const data=Object.fromEntries(new FormData(form)),name=String(data.display_name||'').trim();if(!name)return fieldProblem(form.elements.display_name,'Enter the name to put on this person’s lunch.');let lines;try{lines=sharedLunchLines(data.shared_link)}catch(error){return fieldProblem(form.elements.shared_link,error.message)}const plan=read(localPlanKey,null);if(!plan)return notice('Save the group plan before collecting sandwich links.',true);const participants=Array.isArray(plan.participants)?[...plan.participants]:[],index=participants.findIndex(person=>String(person.display_name||'').trim().toLocaleLowerCase()===name.toLocaleLowerCase()),person={display_name:name,items:lines};if(index>=0)participants[index]=person;else participants.push(person);const next={...plan,participants,updated_at:new Date().toISOString()};if(!write(localPlanKey,next))return notice('This browser could not save that sandwich. The link was not sent anywhere.',true);notice(`${name}’s choices are saved on this device. Nothing was sent to the deli.`);showLocalOrganizer(next)}
 function removeLocalContribution(index){const plan=read(localPlanKey,null),participants=Array.isArray(plan?.participants)?[...plan.participants]:[];if(!Number.isInteger(index)||index<0||index>=participants.length)return;participants.splice(index,1);const next={...plan,participants,updated_at:new Date().toISOString()};if(write(localPlanKey,next))showLocalOrganizer(next);else notice('This browser could not update the local plan.',true)}

 async function createGroup(form){
  const data=Object.fromEntries(new FormData(form)),name=String(data.name||'').trim(),organizer=String(data.organizer_name||'').trim(),deadline=new Date(data.deadline_at),pickup=data.requested_pickup_at?new Date(data.requested_pickup_at):null;
  if(name.length<2)return fieldProblem(form.elements.name,'Give this group a name.');if(!organizer)return fieldProblem(form.elements.organizer_name,'Enter the organizer’s name.');if(Number.isNaN(deadline.valueOf())||deadline<=new Date())return fieldProblem(form.elements.deadline_at,'Choose a future contribution deadline.');if(pickup&&(Number.isNaN(pickup.valueOf())||pickup<=deadline))return fieldProblem(form.elements.requested_pickup_at,'Requested pickup must be after the contribution deadline.');
  if(!connected())return saveDraft(form);
  const body={name,organizer_name:organizer,deadline_at:deadline.toISOString()};if(pickup)body.requested_pickup_at=pickup.toISOString();
  const button=form.querySelector('button[type="submit"]');button.disabled=true;
  try{
   const response=await Deli.request('/groups','POST',body),group=response.group||response,id=groupID(group);
   if(!validID(id)||!validToken(response.organizer_token)||!validToken(response.invite_token))throw new Error('The group service returned an incomplete response.');
   access={group_id:id,organizer_token:response.organizer_token,invite_token:response.invite_token};const stored=write(stateKey,access);savePlan(id,planFromData(data));
   showOrganizer(group);notice(stored?'Group created. Send the invitation link when you’re ready.':'Group created, but this browser could not retain the private organizer access. Keep this page open and copy the invitation now.',!stored);
  }catch(error){notice(error.message,true);button.disabled=false}
 }

 async function joinGroup(form){
  if(!invite||!connected())return notice('This group can’t take additions here. Ask the organizer for the current ordering link or call them directly.',true);
  const displayName=String(new FormData(form).get('display_name')||'').trim(),button=form.querySelector('button[type="submit"]');button.disabled=true;
  if(!displayName){button.disabled=false;notice('Enter the name the organizer should see.',true);form.elements.display_name.focus();return}
  try{
   const response=await Deli.request(`/groups/${encodeURIComponent(invite.group_id)}/participants`,'POST',{display_name:displayName},invite.token),participant=response.participant||response;
   if(!validID(participant.id||participant.participant_id)||!validToken(response.participant_token))throw new Error('The group service returned an incomplete participant response.');
   const context={group_id:invite.group_id,participant_id:participant.id||participant.participant_id,participant_token:response.participant_token,display_name:participant.display_name||displayName,version:Number(participant.version||0)};
   if(!write(contextKey,context)){notice('You joined the group, but this browser could not retain the private access needed to add a sandwich. Keep this page open and contact the organizer instead of joining again.',true);return}
   location.assign('menu.html');
  }catch(error){notice(error.message,true);button.disabled=false}
 }

 async function refreshGroup(){
  if(!access||!connected())return;
  try{const response=await Deli.request(`/groups/${encodeURIComponent(access.group_id)}`,'GET',undefined,access.organizer_token);showOrganizer(response.group||response)}catch(error){notice(error.message,true)}
 }

 function checkoutPanel(quote){
  const panel=$('#group-checkout');panel.hidden=false;panel.innerHTML=`<p class="expansion-kicker">ONE ORGANIZER PAYMENT</p><h2>REVIEW THE GROUP</h2><div class="quote-lines">${(quote.items||[]).map(line=>{const details=[line.recipient_name?'For '+line.recipient_name:'',...(line.option_names||[]),line.note?'Request: '+line.note:''].filter(Boolean).join(' · ');return`<p><span>${Number(line.quantity)} × ${esc(line.name)}${details?`<small>${esc(details)}</small>`:''}</span><strong>${money(line.line_cents)}</strong></p>`}).join('')}</div><p class="quote-total"><span>Total</span><strong>${money(quote.total_cents)}</strong></p><form id="group-payment-form"><label>Pickup name<input name="pickup_name" required maxlength="100" autocomplete="name" value="${esc(current?.organizer_name||'')}"></label><label>Email <span>Optional</span><input name="email" type="email" maxlength="254" autocomplete="email"></label><label>Phone <span>Optional</span><input name="phone" type="tel" maxlength="32" autocomplete="tel"></label><button class="expansion-primary full" type="submit">Continue to secure payment · ${money(quote.total_cents)}</button></form><p class="form-help">One payment covers the combined group order. It reaches the kitchen only after the payment provider confirms payment.</p>`;panel.scrollIntoView({behavior:'smooth',block:'start'});
 }

 function paymentPanel(group){
  const panel=$('#group-checkout'),payment=group?.payment,status=String(group?.status||'payment_pending'),title=({paid:'PAYMENT CONFIRMED',partially_refunded:'PARTIAL REFUND RECORDED',refunded:'PAYMENT REFUNDED',disputed:'PAYMENT UNDER REVIEW',cancelled:'ORDER CANCELLED',expired:'PAYMENT NOT COMPLETED',payment_failed:'PAYMENT NOT COMPLETED',payment_pending:'PAYMENT IN PROGRESS'}[status]||'PAYMENT STATUS'),rawOrderStatus=String(payment?.order_status||'unavailable'),orderStatus=({new:'Received',preparing:'Preparing',ready:'Ready for pickup',completed:'Picked up',cancelled:'Cancelled',pending_payment:'Waiting for payment',payment_failed:'Payment failed',expired:'Expired'}[rawOrderStatus]||rawOrderStatus.replaceAll('_',' ')),paymentStatus=String(payment?.payment_status||'unavailable').replaceAll('_',' '),expiry=status==='payment_pending'?dateLabel(payment?.checkout_expires_at):'',privateAccess=hasPrivateOrderAccess(payment?.order_id);
  const message=status==='paid'?`The group payment is confirmed. The kitchen status is ${orderStatus}. No payment action is needed here.`:status==='partially_refunded'?'The payment record includes a partial refund. Check the private order status for the current amount and kitchen status.':status==='refunded'?'The group payment was refunded. No payment action is available here.':status==='disputed'?'The payment is under review. Call the deli if the organizer needs help with the payment record.':status==='payment_pending'?`A secure payment request already exists. Do not create another. ${privateAccess?'Continue or check it through Orders on the menu.':'Its private payment link remains on the browser that opened it.'}`:'This payment cannot be continued from the group page. Call the deli to review the group before taking another payment action.';
  panel.hidden=false;panel.innerHTML=`<p class="expansion-kicker">ONE ORGANIZER PAYMENT</p><h2>${esc(title)}</h2>${payment?`<dl><div><dt>Order</dt><dd>${esc(payment.order_id||'Unavailable')}</dd></div><div><dt>Payment</dt><dd>${esc(paymentStatus)}</dd></div><div><dt>Order status</dt><dd>${esc(orderStatus)}</dd></div>${expiry?`<div><dt>Payment window</dt><dd>${esc(expiry)}</dd></div>`:''}</dl>`:'<p class="form-help">The current payment record could not be loaded. Refresh before taking any further action.</p>'}<p class="form-help">${esc(message)}</p>${privateAccess?`<a class="expansion-secondary full" href="menu.html?order=${encodeURIComponent(payment.order_id)}">Open private order status</a>`:'<a class="expansion-secondary full" href="tel:+18176705729">Call the deli</a>'}`;
 }

 async function requestQuote(button){
  button.disabled=true;
  try{
   let attempt=read(attemptKey,null);if(attempt?.group_id!==access.group_id)attempt={group_id:access.group_id,quote_idempotency_key:Deli.uid('group_quote_'),created_at:new Date().toISOString()};if(!write(attemptKey,attempt))throw new Error('Allow site storage before finalizing the group so the same request can be safely retried.');
   const response=await Deli.request(`/groups/${encodeURIComponent(access.group_id)}/quote`,'POST',{expected_version:Number(current.version),idempotency_key:attempt.quote_idempotency_key},access.organizer_token),quote=response.quote||response;
   if(!quote.quote_id||!Array.isArray(quote.items))throw new Error('The group total could not be read. Refresh and try again.');
   attempt={...attempt,quote,idempotency_key:attempt.idempotency_key||Deli.uid('group_checkout_')};if(!write(attemptKey,attempt))throw new Error('The group was finalized, but this browser could not save the protected payment retry. Keep this page open and do not create another checkout.');checkoutPanel(quote);
  }catch(error){notice(error.message,true);button.disabled=false}
 }

 async function payGroup(form){
  const attempt=read(attemptKey,null);if(!attempt?.quote?.quote_id)return notice('Refresh the group total before opening payment.',true);
  const data=Object.fromEntries(new FormData(form)),body={quote_id:attempt.quote.quote_id,idempotency_key:attempt.idempotency_key,pickup_name:data.pickup_name.trim()};if(data.email)body.email=data.email.trim();if(data.phone)body.phone=data.phone.trim();
  const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent='Opening secure payment…';
  try{
   const response=await Deli.request('/checkouts','POST',body),url=safeCheckoutURL(response.checkout_url);
   if(response.checkout_url!==null&&!url)throw new Error('The secure payment page was not available. This same request can be retried.');
   if(!persistOrderRecovery(response,attempt,body))throw new Error('The order was created, but this browser could not save its private recovery key. Keep this page open and do not create another checkout.');
   if(url)location.assign(url);else{notice('Payment status is being confirmed. Open Orders from the menu to check it.');location.assign('menu.html?checkout=return')}
  }catch(error){notice(error.message,true);button.disabled=false;button.textContent='Retry the same secure payment request'}
 }

 async function boot(){
  consumeInvite();const draft=read(draftKey,{});for(const [name,value] of Object.entries(draft)){const field=$(`[name="${CSS.escape(name)}"]`);if(field)field.value=String(value)}
  initGroupBrief();
  try{await Deli.init()}catch{}
  if(invite)return showJoin();
  try{const menu=await Deli.menu();products=new Map((menu.items||[]).map(item=>[item.id,item]))}catch{}
  if(access?.group_id&&validToken(access.organizer_token)&&connected())return refreshGroup();
  if(!connected()){const local=read(localPlanKey,null);$('#connection-note').hidden=false;if(local?.id==='local_plan'){showLocalOrganizer(local);return}}
  $('#create-panel').hidden=false;
 }

 document.addEventListener('submit',event=>{event.preventDefault();if(event.target.id==='create-group-form')createGroup(event.target);if(event.target.id==='join-group-form')joinGroup(event.target);if(event.target.id==='group-payment-form')payGroup(event.target);if(event.target.id==='local-contribution-form')saveLocalContribution(event.target)});
 document.addEventListener('click',event=>{const button=event.target.closest('[data-group-action]');if(!button)return;const action=button.dataset.groupAction;if(action==='refresh')refreshGroup();if(action==='quote')requestQuote(button);if(action==='copy'){const field=$('#group-share');if(field)copyLink(field,copyFeedback,'Invitation link copied.')}if(action==='copy-message'){const field=$('#group-share');if(field)copyInvitation(organizerInviteText(current,field.value,currentPlan(groupID(current))))}if(action==='calendar')downloadCalendar(current,currentPlan(groupID(current)).recurrence==='weekly');if(action==='calendar-local')downloadCalendar(current,current?.planning?.recurrence==='weekly');if(action==='edit-local'){$('#dashboard').hidden=true;$('#create-panel').hidden=false;$('#create-group-form [name="name"]')?.focus()}if(action==='remove-local')removeLocalContribution(Number(button.dataset.localIndex));if(action==='print-labels')window.print();if(action==='copy-brief'){const field=$('#group-brief-text');if(field)copyBrief(field)}if(action==='share-brief'){const field=$('#group-brief-text');if(field)shareBrief(field)}});
 // "Plan a group lunch" links to the form. Once a plan is saved the form is hidden, so the link goes to the plan instead.
 document.addEventListener('click',event=>{
  const link=event.target.closest('a[href="#create-panel"]');if(!link||!$('#create-panel').hidden||event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const panel=[$('#dashboard'),$('#join-panel')].find(item=>!item.hidden);if(!panel)return;
  event.preventDefault();panel.tabIndex=-1;panel.focus({preventScroll:true});panel.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 });
 // The page's content security policy drops inline style attributes, so the meter width is set as a property.
 const paintProgress=()=>document.querySelectorAll('.group-progress__meter > span[data-progress]').forEach(bar=>{const width=Math.max(0,Math.min(100,Number(bar.dataset.progress)||0))+'%';if(bar.style.width!==width)bar.style.width=width});
 new MutationObserver(paintProgress).observe(document.body,{childList:true,subtree:true});
 boot();
})();
