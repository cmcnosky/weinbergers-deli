'use strict';

const $=selector=>document.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),money=cents=>'$'+(Number(cents||0)/100).toFixed(2);
let menuFresh=false;
let menu=[],orders=[],settings={accepting_orders:false,prep_minutes:20},activeView='queue',timer,selectedOrder=null,token=sessionStorage.getItem('wd-staff-token')||'',currentUser=null,lastSuccessfulRefresh=null,refreshing=false,contentManagementOnly=false;
const refundStoreKey='wd-staff-refund-attempts-v1';
let refundAttempts=(()=>{try{const value=JSON.parse(sessionStorage.getItem(refundStoreKey))||{};return Object.fromEntries(Object.entries(value).filter(([id,attempt])=>id&&attempt?.body&&Number.isInteger(attempt.body.amount_cents)&&attempt.body.amount_cents>0&&typeof attempt.body.reason==='string'&&typeof attempt.body.idempotency_key==='string'))}catch{return{}}})();
const modal=$('#staff-dialog');
const manager=()=>currentUser?.role==='manager';
const statusName=status=>({new:'Received',preparing:'Preparing',ready:'Ready for pickup',completed:'Picked up',cancelled:'Cancelled',pending_payment:'Waiting for payment'}[status]||String(status||'Unknown').replaceAll('_',' '));
const optionText=line=>Array.isArray(line.option_names)?line.option_names.join(', '):Array.isArray(line.options)?line.options.map(option=>typeof option==='string'?option:option.name).join(', '):'';
const findOrder=id=>orders.find(item=>item.id===id)||window.StaffOperations?.findOrder(id)||(selectedOrder?.id===id?selectedOrder:null);
const paymentConfirmed=status=>status==='paid'||status==='partially_refunded';
function saveRefundAttempts(){sessionStorage.setItem(refundStoreKey,JSON.stringify(refundAttempts))}

function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(timer);timer=setTimeout(()=>$('#toast').classList.remove('visible'),4000)}
function open(title,content){$('#staff-dialog-content').innerHTML=`<div class="modal-pad"><div class="modal-head"><h2 id="staff-dialog-title">${title}</h2><button class="close" data-action="close" aria-label="Close dialog">×</button></div><p id="dialog-feedback" class="info-line" role="alert" hidden></p>${content}</div>`;if(!modal.open)modal.showModal()}
function request(path,method='GET',body){const sessionToken=token;return Deli.request(path,method,body,sessionToken).then(response=>{if(token!==sessionToken)throw Object.assign(new Error('The staff session changed. Sign in again.'),{code:'session_changed'});return response})}
function connected(ok,message){$('#connection-bar').classList.toggle('offline',!ok);$('#connection-state').textContent=message|| (ok?'● Connected':'● Connection interrupted');$('#last-refresh').textContent=lastSuccessfulRefresh?'Last update '+lastSuccessfulRefresh.toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit'}):''}

function ticket(order){
 const next={new:'preparing',preparing:'ready',ready:'completed'}[order.status],held=!paymentConfirmed(order.payment_status);
 const when=ticketTiming(order),action={new:'Start preparing →',preparing:'Mark ready ✓',ready:'Confirm pickup ✓'}[order.status];
 return `<article class="ticket${held?' payment-hold':''}">
  <div class="ticket-top"><h3>${esc(order.id)}</h3><span class="ticket-time${when.late?' late':''}">${esc(when.clock)}</span></div>
  <div class="ticket-pickup">${esc(when.label)}</div>
  <p class="ticket-meta">${esc(order.pickup_name||'Pickup')} · ${held?'Payment hold':'Paid pickup'}</p>
  ${held?paymentWarning(order):''}
  ${(order.items||[]).map((line,i)=>ticketLine(line,i)).join('')}
  <div class="ticket-actions">${next&&!held?`<button class="primary" data-next="${esc(order.id)}" data-status="${next}">${action}</button>`:''}<button class="secondary" data-detail="${esc(order.id)}" aria-label="Details for ${esc(order.id)}">Details</button></div>
 </article>`;
}
function deliTime(ms){
 return new Date(ms).toLocaleString('en-US',{timeZone:'America/Chicago',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
}
function ticketTiming(order,now=Date.now()){
 const promise=Date.parse(order.promised_at),placed=Date.parse(order.created_at),estimate=Number(order.promised_minutes);
 const scheduled=Number.isFinite(promise),canEstimate=Number.isFinite(estimate)&&estimate>0;
 const sortAt=scheduled?promise:Number.isFinite(placed)?placed+(canEstimate?estimate*60000:0):Infinity;
 const label=scheduled?'Pickup · '+deliTime(promise):canEstimate?estimate+' min estimate':'Pickup time unavailable';
 const mins=Math.trunc((promise-now)/60000);
 const counting=scheduled&&paymentConfirmed(order.payment_status)&&['new','preparing'].includes(order.status);
 const elapsed=Number.isFinite(placed)?Math.max(0,Math.floor((now-placed)/60000))+'m elapsed':'Time unavailable';
 const clock=!paymentConfirmed(order.payment_status)?'On hold':order.status==='ready'?'Ready':!counting?elapsed:mins<0?(-mins)+'m late':mins===0?'Due now':'Due in '+mins+'m';
 return {label,clock,late:counting&&mins<0,sortAt};
}
function paymentWarning(order){
 return `<p class="ticket-payment-hold" role="status"><strong>HOLD — payment needs review</strong><span>${esc(String(order.payment_status||'unconfirmed').replaceAll('_',' '))}. Ask a manager before preparing or handing over this order.</span></p>`;
}
function ticketLine(line,index,prices=false){
 const choices=optionText(line);
 return `<div class="ticket-item">
  <b>${esc(line.quantity)}×</b>
  <div><span class="ticket-who">Item ${index+1}${line.recipient_name?' · For '+esc(line.recipient_name):''}</span>
  <strong>${esc(line.name)}</strong>
  ${choices?`<span class="ticket-choices">${esc(choices)}</span>`:line.note?'':'<small>As listed</small>'}
  ${line.note?`<span class="request">Request · ${esc(line.note)}</span>`:''}
  ${prices&&line.line_cents!=null?`<small>${money(line.line_cents)}</small>`:''}</div>
 </div>`;
}

function renderQueue(){
 const eligible=orders.filter(order=>['new','preparing','ready'].includes(order.status));
 const due=new Map(eligible.map(order=>[order,ticketTiming(order).sortAt]));
 eligible.sort((a,b)=>due.get(a)-due.get(b));
 $('#active-count').textContent=eligible.filter(order=>['new','preparing','ready'].includes(order.status)).length;
 $('#ready-count').textContent=eligible.filter(order=>order.status==='ready'&&paymentConfirmed(order.payment_status)).length;
 $('#done-count').textContent=eligible.filter(order=>order.status==='preparing'&&paymentConfirmed(order.payment_status)).length;
 $('#board').innerHTML=['new','preparing','ready'].map(status=>{const list=eligible.filter(order=>order.status===status);return`<section class="board-column" aria-label="${{new:'New orders',preparing:'Preparing',ready:'Ready for pickup'}[status]}"><div class="column-head ${status}"><i></i><span>${{new:'NEW ORDERS',preparing:'PREPARING',ready:'READY FOR PICKUP'}[status]}</span><span>${list.length}</span></div>${list.map(ticket).join('')||`<div class="column-empty"><span aria-hidden="true">${status==='new'?'↘':status==='preparing'?'◷':'✓'}</span><strong>${status==='new'?'No new paid orders':status==='preparing'?'No orders being prepared':'No orders ready for pickup'}</strong><p>${status==='new'?'Paid pickup orders appear here after processor confirmation.':status==='preparing'?'Orders move here when preparation starts.':'Orders move here when they are ready.'}</p></div>`}</section>`}).join('');
 $('#service-status').textContent=settings.accepting_orders?'● Accepting orders':'● Orders paused';$('#service-status').classList.toggle('paused',!settings.accepting_orders);$('#pause-orders').textContent=settings.accepting_orders?'Pause new orders':'Resume orders';
 $('#pause-orders').disabled=!manager()||!menuFresh;$('#prep-time').disabled=!manager()||!menuFresh;if(![...$('#prep-time').options].some(option=>+option.value===settings.prep_minutes))$('#prep-time').add(new Option(settings.prep_minutes+' minutes',settings.prep_minutes));$('#prep-time').value=settings.prep_minutes;
 const unresolved=manager()?Object.entries(refundAttempts):[],recovery=$('#refund-recovery');recovery.hidden=!unresolved.length;recovery.innerHTML=unresolved.map(([id,attempt])=>`<div><span><strong>Refund response not confirmed</strong> · ${esc(id)} · ${money(attempt.body.amount_cents)}</span><button class="secondary" data-refund-confirm="${esc(id)}">Retry safely</button></div>`).join('');
}

function stockImage(item) {
 if (!item.image) return '<span class="stock-thumb" aria-hidden="true">—</span>';
 const media = window.DELI_MEDIA?.[item.image];
 const sources = media?.sources || [];
 const first = sources[0];
 const coverRatio = first ? Math.max(1, first.width / first.height) : 1;
 const sizes = `(max-width: 640px) ${Math.ceil(54 * coverRatio)}px, ${Math.ceil(64 * coverRatio)}px`;
 const srcset = sources.map(source => `${esc(source.src)} ${source.width}w`).join(', ');
 return `<img src="${esc(first?.src || item.image)}" ${srcset ? `srcset="${srcset}" sizes="${sizes}"` : ''} alt="" loading="lazy" decoding="async" width="64" height="64">`;
}

function renderStock(){const query=$('#stock-search').value.toLowerCase();const list=menu.filter(item=>(item.name+' '+item.category).toLowerCase().includes(query));$('#stock-list').innerHTML=list.length?list.map(item=>`<div class="stock-row">${stockImage(item)}<div><h3>${esc(item.name)}</h3><p>${esc(item.category)} · ${esc(item.price_label)}</p></div><button class="${item.sold_out?'danger':'secondary'}" data-stock="${esc(item.id)}" ${menuFresh?'':'disabled'} aria-pressed="${item.sold_out}">${item.sold_out?'Unavailable · Make available':'Available · Mark unavailable'}</button></div>`).join(''):'<p class="staff-subtitle">No matching items. Try another name.</p>'}

async function fetchQueue(){let list=[],cursor='';do{const response=await request('/staff/orders?status=new,preparing,ready&limit=200'+(cursor?'&cursor='+encodeURIComponent(cursor):''));list.push(...(response.orders||[]));const next=response.page?.has_more?response.page?.next_cursor:'';if(next&&next===cursor)throw new Error('The queue could not advance. Refresh again.');cursor=next||'';}while(cursor);return {orders:list}}

async function refresh(){
 if(!token||refreshing===token)return;const refreshToken=token;refreshing=token;
 try{
  const [menuResult,queueResult]=await Promise.allSettled([Deli.menu(),fetchQueue()]);
  if(token!==refreshToken)return;
  const menuResponse=menuResult.status==='fulfilled'?menuResult.value:null;
  menuFresh=Boolean(menuResponse&&!menuResponse.connection_error&&menuResponse.source!=='bundled');
  if(menuFresh){menu=menuResponse.items||[];settings=menuResponse.ordering||settings}
  if(queueResult.status==='rejected')throw queueResult.reason;
  orders=queueResult.value.orders||[];lastSuccessfulRefresh=new Date();
  connected(menuFresh,menuFresh?'● Connected':'● Orders current · menu updates unavailable');
  renderQueue();if(activeView==='stock')renderStock();
 }catch(error){
  if(token!==refreshToken)return;
  menuFresh=false;connected(false,'● Updates paused — showing last received queue');renderQueue();if(activeView==='stock')renderStock();
  if(error.status===401||error.code==='invalid_token'||error.code==='token_expired')return signOut(false,'Your session ended. Sign in again.');
  toast(error.message);
 }finally{if(refreshing===refreshToken)refreshing=false}
}

async function change(path,method,body){try{await request(path,method,body);await refresh();if(activeView==='history')await StaffOperations.history();return true}catch(error){toast(error.message);return false}}
function auditSummary(event){if(event.summary)return event.summary;const details=event.details||event.after||{};if(typeof details==='string')return details;if(details.status)return statusName(details.status);if(details.sold_out!==undefined)return details.sold_out?'Marked unavailable':'Made available';return Object.entries(details).filter(([key])=>!['token','password','secret'].some(word=>key.toLowerCase().includes(word))).map(([key,value])=>`${key.replaceAll('_',' ')}: ${value}`).join(' · ')||'Recorded change'}
async function showAudit(){try{const response=await request('/staff/audit'),events=response.events||response.audit||[];$('#audit-list').innerHTML=events.length?events.map(event=>`<div class="audit-event"><time>${new Date(event.created_at).toLocaleString()}</time><div><strong>${esc((event.event_type||event.action||'Update').replaceAll('_',' '))}</strong><small>${esc(event.actor_email||event.actor_role||event.role||'staff')} · ${esc(auditSummary(event))}</small></div></div>`).join(''):'<p class="staff-subtitle" style="padding:25px 0">No recorded changes yet.</p>'}catch(error){toast(error.message)}}

function view(name){
 if(window.StaffOperations?.canLeaveView()===false||window.StaffExpansion?.canLeaveView()===false)return;
 window.StaffExpansion?.invalidate();
 if(!['queue','history'].includes(name)&&!manager())return toast('Manager access is required.');activeView=name;
 const views={queue:'#queue',stock:'#availability',audit:'#audit-view',accounts:'#accounts-view',setup:'#setup-view'};
 $('#operations-view').hidden=Boolean(views[name]);
 Object.entries(views).forEach(([key,selector])=>$(selector).hidden=key!==name);
 document.querySelectorAll('#staff-sections button').forEach(button=>{button.classList.toggle('selected',button.dataset.view===name);button.setAttribute('aria-current',button.dataset.view===name?'page':'false')});
 $('#staff-title').textContent=name==='queue'?'PICKUP ORDERS':'DELI OPERATIONS';
 $('.board-intro .staff-subtitle').textContent=name==='queue'?'Track each paid pickup order, its status, and requested changes.':'Keep the menu, ordering and kitchen in step.';
 $('.board-flow').hidden=name!=='queue';
 if(!views[name]){if(['automation','insights','catering'].includes(name))window.StaffExpansion.show(name);else StaffOperations.show(name);}
 if(name==='stock')renderStock();if(name==='audit')showAudit();if(name==='accounts')showUsers();if(name==='setup')showSetup();
}

function orderDetail(id){
 const order=findOrder(id);if(!order)return;selectedOrder=order;const remaining=Math.max(0,order.total_cents-(order.refunded_cents||0));
 open(esc(order.id),`<div class="print-ticket"><h2>${esc(order.id)}</h2><p class="staff-subtitle">${esc(order.pickup_name||'Pickup')} · ${esc(statusName(order.status))} · ${money(order.total_cents)}</p><p class="ticket-pickup">${esc(ticketTiming(order).label)}</p>
  ${!paymentConfirmed(order.payment_status)?paymentWarning(order):''}
  <div class="ticket-receipt">${(order.items||[]).map((line,i)=>ticketLine(line,i,true)).join('')}</div>
  ${order.latest_delay?`<p class="info-line"><strong>Pickup revised.</strong> ${esc(order.latest_delay.reason)} · now ${esc(deliTime(Date.parse(order.promised_at)))}</p>`:''}
  ${Number.isFinite(Date.parse(order.created_at))?`<p class="fine">Placed ${esc(deliTime(Date.parse(order.created_at)))}</p>`:''}<p class="fine">Payment: ${esc(order.payment_status)} · Refunded: ${money(order.refunded_cents||0)}</p></div><div class="ticket-detail-actions"><button class="secondary full" data-print="${esc(order.id)}">Print ticket</button>${manager()&&paymentConfirmed(order.payment_status)&&['new','preparing'].includes(order.status)?`<button class="secondary full" data-delay="${esc(order.id)}">Revise pickup time</button>`:''}${manager()&&['new','preparing'].includes(order.status)?`<button class="danger full" data-cancel="${esc(order.id)}">Cancel order</button>`:''}${manager()&&paymentConfirmed(order.payment_status)&&remaining?`<button class="secondary full" data-refund="${esc(order.id)}">Refund up to ${money(remaining)}</button>`:''}</div>`)
}
function delayForm(id){const order=findOrder(id);if(!order)return;open('Revise pickup time',`<form id="order-delay-form" data-order="${esc(id)}"><p class="staff-subtitle">The customer’s order status will show the revised time and your reason. The original promise stays in the timeline.</p><label class="staff-field">Additional time<select name="additional_minutes"><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15" selected>15 minutes</option><option value="20">20 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></label><label class="staff-field">Reason<textarea name="reason" minlength="3" maxlength="240" required placeholder="For example, lunch rush is heavier than expected"></textarea></label><button class="primary full" type="submit">Save revised pickup time</button></form>`)}

async function setRushWait(minutes,button){if(!manager()||button.disabled)return;
 const buttons=document.querySelectorAll('[data-rush]');buttons.forEach(b=>b.disabled=true);try{const current=await request('/staff/automation');const body={expected_version:current.version,reason:minutes?'Kitchen set a temporary lunch-rush wait':'Kitchen cleared the temporary lunch-rush wait',manual_delay_minutes:minutes,override_expires_at:minutes?new Date(Date.now()+60*60000).toISOString():null};const result=await request('/staff/automation','PATCH',body);$('#rush-status').textContent=minutes?`New pickup promises include ${minutes} extra minutes until ${new Date(result.override_expires_at).toLocaleTimeString('en-US', {timeZone:'America/Chicago',hour:'numeric',minute:'2-digit',timeZoneName:'short'})}.`:'Temporary rush wait cleared.';toast(minutes?`Added ${minutes} minutes to new pickup promises.`:'Temporary rush wait cleared.')}catch(error){toast(error.message)}finally{buttons.forEach(b=>b.disabled=false)}}
function refundForm(id){const order=findOrder(id);if(!order)return;const remaining=order.total_cents-(order.refunded_cents||0),attempt=refundAttempts[id];if(attempt){open('Confirm refund status',`<p class="staff-subtitle">A ${money(attempt.body.amount_cents)} refund request for ${esc(id)} is awaiting a confirmed response.</p><p class="info-line">Reason: ${esc(attempt.body.reason)}. Retrying sends the same idempotency key and cannot create a second refund.</p><button class="danger full" data-refund-confirm="${esc(id)}">Retry the same refund request</button><button class="secondary full" data-action="close">Close</button>`);return}open('Refund '+esc(id),`<p class="staff-subtitle">Refunds are submitted to the payment processor. Confirm the amount and record a reason.</p><label class="staff-field">Amount<input id="refund-amount" type="number" min="0.01" max="${(remaining/100).toFixed(2)}" step="0.01" value="${(remaining/100).toFixed(2)}"></label><label class="staff-field">Reason<textarea id="refund-reason" minlength="3" maxlength="180" required></textarea></label><button class="danger full" data-refund-confirm="${esc(id)}">Submit refund</button>`)}

async function showUsers(){try{const response=await request('/staff/users'),users=response.users||[];$('#user-list').innerHTML=users.length?users.map(user=>`<div class="management-row"><div><strong>${esc(user.email)}</strong><small>${esc(user.role)} · ${user.active?'Active':'Disabled'}</small></div>${user.id!==currentUser.id?`<div class="account-actions"><label>Role<select data-user-role="${esc(user.id)}"><option value="kitchen" ${user.role==='kitchen'?'selected':''}>Kitchen</option><option value="manager" ${user.role==='manager'?'selected':''}>Manager</option></select></label><button class="secondary" data-user="${esc(user.id)}" data-active="${!user.active}">${user.active?'Disable':'Restore'}</button></div>`:'<span>Current account</span>'}</div>`).join(''):'<p class="staff-subtitle">No staff accounts returned.</p>'}catch(error){toast(error.message)}}
function statusCard(label,badge,tone,detail){return`<article class="integration-card ${esc(tone)}"><span>${esc(badge)}</span><h3>${esc(label)}</h3><p>${esc(detail)}</p></article>`}
const reasonLabel=reason=>({persistent_postgresql_not_configured:'Persistent PostgreSQL is not configured',application_secret_not_configured:'Application secret is not configured',payment_provider_not_configured:'Payment processor is not configured',ordering_not_approved:'Ordering launch is not approved',tax_configuration_not_approved:'Tax configuration is not approved',service_hours_not_approved:'Service hours are not approved',service_timezone_invalid:'Service timezone is invalid',https_origin_required:'Secure public origins are required',ordering_paused:'New ordering is paused'}[reason]||String(reason).replaceAll('_',' '));
async function showSetup(){
 try{
  const [status,jobs]=await Promise.all([request('/staff/integrations'),request('/staff/jobs')]);
  const reasons=(status.blocking_reasons||[]).map(reasonLabel),paymentConfigured=status.payment?.configured===true&&status.payment?.webhook_configured===true,orderingConfigured=status.ordering?.checkout_enabled===true,kitchenBrowser=status.kitchen?.browser_queue===true,kitchenAdapter=status.kitchen?.webhook_configured===true||status.kitchen?.print_configured===true,workerTimestamp=status.worker?.last_seen_at||'',workerHealthy=status.worker?.healthy===true&&Boolean(workerTimestamp),reconciliationKeys=['unresolved_webhooks','unlinked_disputes','ambiguous_checkouts','ambiguous_refunds'],reconciliation=status.reconciliation||{},reconciliationReported=Boolean(status.reconciliation)&&reconciliationKeys.every(key=>Object.prototype.hasOwnProperty.call(reconciliation,key)),reconciliationTotal=reconciliationKeys.reduce((sum,key)=>sum+Number(reconciliation[key]||0),0),backup=status.backup||{},backupTime=backup.last_success_at?new Date(backup.last_success_at).toLocaleString():'none reported';
  const kitchenBadge=kitchenBrowser&&kitchenAdapter?'CONFIGURED':kitchenBrowser?'BROWSER QUEUE':kitchenAdapter?'ADAPTER CONFIGURED':'UNAVAILABLE',kitchenDetail=kitchenBrowser&&kitchenAdapter?'The browser queue and at least one outbound kitchen adapter are configured; hardware delivery is not proven here.':kitchenBrowser?'The browser queue is available. The external printer/POS model remains unknown.':kitchenAdapter?'At least one outbound kitchen adapter is configured, but the browser queue is unavailable.':'No browser queue or outbound kitchen adapter was reported.';
  const workerBadge=workerTimestamp?(workerHealthy?'HEALTHY HEARTBEAT':'ATTENTION'):status.worker?.healthy===false?'ATTENTION':'NOT REPORTED',workerTone=workerTimestamp?(workerHealthy?'configured':'attention'):status.worker?.healthy===false?'attention':'neutral',workerDetail=workerTimestamp?`Last heartbeat ${new Date(workerTimestamp).toLocaleString()} · ${status.worker.failed_jobs||0} failed jobs.`:status.worker?.healthy===false?'The server reports the delivery worker is unhealthy and no recent heartbeat timestamp was returned.':'No delivery-worker heartbeat timestamp was returned.';
  $('#integration-status').innerHTML=[
   statusCard('Operations',status.ready?'NO SERVER BLOCKERS':'ATTENTION',status.ready?'configured':'attention',status.ready?'The server reports no current launch or delivery blocker. This is not a live transaction or hardware test.':reasons.join(' · ')||'Readiness checks are incomplete.'),
   statusCard('Ordering server',orderingConfigured?'SERVER CONFIGURED':'NEEDS SETUP',orderingConfigured?'configured':'attention',orderingConfigured?'Checkout approval, tax, and service-hour flags are enabled.':'One or more server launch flags are incomplete.'),
   statusCard('Payments',paymentConfigured?'CONFIGURED':'NEEDS SETUP',paymentConfigured?'configured':'attention',paymentConfigured?`${status.payment.mode||'Configured'} Stripe credentials and signed webhook secret are present; account ownership and settlement are not verified here.`:'Processor credentials or signed webhook secret are not configured.'),
   statusCard('Kitchen',kitchenBadge,kitchenBrowser||kitchenAdapter?'configured':'attention',kitchenDetail),
   statusCard('Receipts',status.email?.configured?'CONFIGURED':'NOT CONFIGURED',status.email?.configured?'configured':'neutral','Email receipts are '+(status.email?.configured?'configured; delivery has not been proven here.':'not configured.')),
   statusCard('Database',status.database?.dialect==='postgresql'?'POSTGRESQL REPORTED':'CHECK DATABASE',status.database?.dialect==='postgresql'?'configured':'attention',status.database?.dialect?`Server reports ${status.database.dialect}${status.database.persistent_required?'; persistent storage is required':''}.`:'Storage status is unavailable.'),
   statusCard('Delivery worker',workerBadge,workerTone,workerDetail),
   statusCard('Reconciliation',!reconciliationReported?'NOT REPORTED':reconciliationTotal?'ACTION NEEDED':'NO OPEN ITEMS',!reconciliationReported?'neutral':reconciliationTotal?'attention':'configured',reconciliationReported?`Unresolved webhooks: ${Number(reconciliation.unresolved_webhooks||0)} · Unlinked disputes: ${Number(reconciliation.unlinked_disputes||0)} · Ambiguous checkouts: ${Number(reconciliation.ambiguous_checkouts||0)} · Ambiguous refunds: ${Number(reconciliation.ambiguous_refunds||0)}.`:'No reconciliation counters were returned by the server.'),
   statusCard('Backups',backup.stale===true?'STALE':backup.last_success_at?'LAST RUN RECORDED':'NOT REPORTED',backup.stale===true?'attention':backup.last_success_at?'configured':'neutral',`Last successful backup: ${backupTime} · Stale: ${backup.stale===true?'yes':backup.stale===false?'no':'not yet known'}. A restore drill remains a separate launch check.`)
  ].join('');
  renderJobs(jobs.jobs||[])
 }catch(error){toast(error.message)}
}
function renderJobs(jobs){$('#job-list').innerHTML=jobs.length?jobs.map(job=>`<div class="management-row"><div><strong>${esc(job.event_type)} · ${esc(job.channel)}</strong><small>${esc(job.state)} · ${job.attempts} attempts${job.error_code?' · '+esc(job.error_code):''}${job.next_attempt_at?' · next '+new Date(job.next_attempt_at).toLocaleString():''}</small></div>${job.state==='failed'?`<button class="secondary" data-retry-job="${esc(job.id)}">Retry</button>`:''}</div>`).join(''):'<p class="staff-subtitle">No outbound delivery jobs.</p>'}

function resetStaffView(){$('#staff-title').textContent='PICKUP ORDERS';$('.board-intro .staff-subtitle').textContent='Track each paid pickup order, its status, and requested changes.';$('.board-flow').hidden=false;menuFresh=false;activeView='queue';selectedOrder=null;orders=[];menu=[];settings={accepting_orders:false,prep_minutes:20};lastSuccessfulRefresh=null;modal.close();$('#staff-dialog-content').innerHTML='';for(const id of ['stock-list','audit-list','user-list','integration-status','job-list','operations-view'])$('#'+id).innerHTML='';for(const id of ['availability','audit-view','accounts-view','setup-view','operations-view'])$('#'+id).hidden=true;$('#queue').hidden=false;document.querySelectorAll('#staff-sections button').forEach(b=>b.classList.toggle('selected',b.dataset.view==='queue'));window.StaffOperations?.reset();window.StaffExpansion?.reset();renderQueue()}
function setAuthenticated(user,accessToken=token,serviceScope=''){resetStaffView();currentUser=user;token=accessToken;contentManagementOnly=serviceScope==='content-management';sessionStorage.setItem('wd-staff-token',token);document.body.classList.toggle('content-management-only',contentManagementOnly);$('#login-view').hidden=true;$('#staff-app').hidden=false;$('#staff-sections').hidden=false;$('#staff-account').hidden=false;$('#staff-identity').textContent=user.email+' · '+user.role;document.querySelectorAll('[data-manager]').forEach(el=>el.hidden=!manager());$('#accounts-tab').hidden=!manager();$('#setup-tab').hidden=!manager();$('#menu-tab').hidden=!manager();$('#activity-tab').hidden=!manager();if(contentManagementOnly){document.title='Menu & prices | Weinberger’s Deli';const skip=$('.skip');skip.setAttribute('href','#operations-view');skip.textContent='Skip to menu editor';document.querySelectorAll('#staff-sections [data-view]').forEach(button=>button.hidden=button.dataset.view!=='editor');setTimeout(()=>{view('editor');$('#staff-title').textContent='MENU & PRICES';$('.board-intro .staff-subtitle').textContent='Edit the published catalogue in a private draft, then review and publish it.'},0);return}refresh();const requested=new URLSearchParams(location.search).get('view');if(manager()&&['editor','ingredients'].includes(requested))setTimeout(()=>view(requested),0)}
async function signOut(callServer=true){if(callServer&&token){try{await request('/auth/logout','POST')}catch{}}token='';currentUser=null;resetStaffView();sessionStorage.removeItem('wd-staff-token');orders=[];menu=[];location.assign('login.html?return=staff.html')}
$('#staff-password-change').onclick=()=>{if(window.StaffOperations?.canLeaveView()===false||window.StaffExpansion?.canLeaveView()===false)return;open('Change your password',`<form id="password-change-form" class="editor-form"><p>Changing your password signs out your other sessions. This session stays open.</p><label>Current password<input name="current_password" type="password" autocomplete="current-password" required></label><label>New password<input name="new_password" type="password" autocomplete="new-password" minlength="14" required></label><label>Repeat new password<input name="repeat_password" type="password" autocomplete="new-password" minlength="14" required></label><p class="fine">Use at least 14 characters.</p><button class="primary full" type="submit">Change password</button></form>`)};
 document.addEventListener('submit',async event=>{if(event.target.id==='order-delay-form'){event.preventDefault();const form=event.target,values=new FormData(form),button=event.submitter;button.disabled=true;try{await request('/staff/orders/'+encodeURIComponent(form.dataset.order)+'/delay','POST',{additional_minutes:Number(values.get('additional_minutes')),reason:String(values.get('reason')||'').trim()});modal.close();await refresh();toast('Pickup time revised.')}catch(error){toast(error.message)}finally{if(button.isConnected)button.disabled=false}return}if(event.target.id!=='password-change-form')return;event.preventDefault();const form=event.target,values=new FormData(form),button=event.submitter;if(values.get('new_password')!==values.get('repeat_password'))return toast('The new passwords do not match.');button.disabled=true;try{await request('/auth/change-password','POST',{current_password:values.get('current_password'),new_password:values.get('new_password')});form.reset();modal.close();toast('Password changed. Other sessions have been signed out.')}catch(error){toast(error.message)}finally{if(button.isConnected)button.disabled=false}});
 $('#staff-logout').onclick=()=>{if(window.StaffOperations?.canLeaveView()!==false&&window.StaffExpansion?.canLeaveView()!==false)signOut()};document.querySelectorAll('#staff-sections [data-view]').forEach(button=>button.onclick=()=>view(button.dataset.view));$('#stock-search').oninput=renderStock;$('#refresh-queue').onclick=refresh;$('#prep-time').onchange=async()=>{if(await change('/staff/settings','PATCH',{prep_minutes:+$('#prep-time').value}))toast('Pickup estimate updated.')};$('#pause-orders').onclick=async()=>{const pausing=settings.accepting_orders;if(pausing&&!confirm('Pause new checkouts? Secure payment pages already issued can still be paid until they expire, for up to 30 minutes.'))return;if(await change('/staff/settings','PATCH',{accepting_orders:!settings.accepting_orders}))toast(settings.accepting_orders?'Ordering resumed.':'New checkouts paused. Issued payment pages remain payable until they expire.')};$('#show-history').onclick=()=>view('history');
$('#new-user-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{await request('/staff/users','POST',{email:$('#new-user-email').value.trim(),password:$('#new-user-password').value,role:$('#new-user-role').value});event.currentTarget.reset();await showUsers();toast('Staff account created.')}catch(error){toast(error.message)}finally{button.disabled=false}});
$('#refresh-jobs').onclick=showSetup;$('#export-orders').onclick=async()=>{try{const exportToken=token,response=await Deli.download('/staff/export',exportToken),blob=await response.blob();if(token!==exportToken||!manager())throw new Error('The staff session changed. Sign in again before exporting.');const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='weinbergers-orders.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(error){toast(error.message)}};

document.addEventListener('click',async event=>{
 const button=event.target.closest('button');if(!button||button.disabled)return;
 if(button.dataset.action==='close'){if(window.StaffOperations?.canLeaveDialog()===false)return;return modal.close()}if(button.dataset.detail)return orderDetail(button.dataset.detail);
 if(button.dataset.rush!==undefined)return setRushWait(Number(button.dataset.rush),button);
 if(button.dataset.delay)return delayForm(button.dataset.delay);
 if(button.dataset.next){const current=findOrder(button.dataset.next);if(!current||!paymentConfirmed(current.payment_status))return toast('This order is on payment hold. Ask a manager to review it.');button.disabled=true;if(await change('/staff/orders/'+encodeURIComponent(button.dataset.next)+'/status','POST',{status:button.dataset.status}))toast(button.dataset.next+' updated.');else button.disabled=false}
 if(button.dataset.stock){const item=menu.find(entry=>entry.id===button.dataset.stock);button.disabled=true;if(await change('/staff/menu/'+encodeURIComponent(item.id),'PATCH',{sold_out:!item.sold_out}))toast(item.sold_out?'Item restored.':'Item marked unavailable.');else button.disabled=false}
 if(button.dataset.cancel){if(!confirm('Cancel '+button.dataset.cancel+'? Payment refunds are handled separately.'))return;button.disabled=true;if(await change('/staff/orders/'+encodeURIComponent(button.dataset.cancel)+'/status','POST',{status:'cancelled'})){modal.close();toast('Order cancelled. Review its payment before issuing a refund.')}else button.disabled=false}
 if(button.dataset.refund)return refundForm(button.dataset.refund);
 if(button.dataset.refundConfirm){const id=button.dataset.refundConfirm;let attempt=refundAttempts[id];if(!attempt){const dollars=Number($('#refund-amount').value),reason=$('#refund-reason').value.trim();if(!Number.isFinite(dollars)||dollars<=0||reason.length<3)return toast('Enter a valid amount and a reason.');attempt={body:{amount_cents:Math.round(dollars*100),reason,idempotency_key:Deli.uid('refund_')},created_at:new Date().toISOString()};refundAttempts[id]=attempt;saveRefundAttempts();renderQueue()}button.disabled=true;button.textContent='Submitting refund…';try{const response=await request('/staff/orders/'+encodeURIComponent(id)+'/refund','POST',attempt.body);delete refundAttempts[id];saveRefundAttempts();await refresh();if(activeView==='history')await StaffOperations.history();if(response.order&&selectedOrder?.id===id)selectedOrder=response.order;open(response.refund?.status==='succeeded'?'Refund completed':'Refund submitted',`<p class="staff-subtitle">${money(response.refund?.amount_cents||attempt.body.amount_cents)} for ${esc(id)}</p><p class="info-line">Processor status: ${esc(response.refund?.status||'processing')}. The order record will reflect the final processor result.</p><button class="secondary full" data-action="close">Close</button>`)}catch(error){button.disabled=false;button.textContent='Retry the same refund request';renderQueue();toast(error.message)}}
 if(button.dataset.print){document.body.classList.add('printing-ticket');window.print();document.body.classList.remove('printing-ticket')}
 if(button.dataset.user){button.disabled=true;try{await request('/staff/users/'+encodeURIComponent(button.dataset.user),'PATCH',{active:button.dataset.active==='true'});await showUsers();toast('Account access updated.')}catch(error){button.disabled=false;toast(error.message)}}
 if(button.dataset.retryJob){button.disabled=true;try{await request('/staff/jobs/'+encodeURIComponent(button.dataset.retryJob)+'/retry','POST');await showSetup();toast('Delivery job queued again.')}catch(error){button.disabled=false;toast(error.message)}}
});
document.addEventListener('change',async event=>{const select=event.target.closest('[data-user-role]');if(!select)return;select.disabled=true;try{await request('/staff/users/'+encodeURIComponent(select.dataset.userRole),'PATCH',{role:select.value});await showUsers();toast('Account role updated.')}catch(error){select.disabled=false;toast(error.message)}});

async function ownerServiceScope(){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);try{const response=await fetch(Deli.ownerApiRoot+'/config',{headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',signal:controller.signal});if(!response.ok)return'';const config=await response.json();return config.service_scope||''}catch{return''}finally{clearTimeout(timer)}}
async function boot(){if(!Deli.ownerApiRoot){$('#login-intro').textContent='Online account access is unavailable right now.';$('#login-status').textContent='The owner service has not been connected to this address.';return}if(!token){location.replace('login.html?return=staff.html'+location.search);return}try{const [response,serviceScope]=await Promise.all([request('/auth/me'),ownerServiceScope()]);setAuthenticated(response.user,token,serviceScope)}catch{sessionStorage.removeItem('wd-staff-token');token='';location.replace('login.html?return=staff.html')}}
modal.addEventListener('cancel',event=>{if(window.StaffOperations?.canLeaveDialog()===false)event.preventDefault()});
boot();window.addEventListener('focus',()=>{if(token&&!contentManagementOnly)refresh()});setInterval(()=>{if(!document.hidden&&token&&!contentManagementOnly)refresh()},8000);
