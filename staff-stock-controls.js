'use strict';
(()=>{
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const dialog=document.querySelector('#staff-dialog');
  const content=document.querySelector('#staff-dialog-content');
  const token=()=>sessionStorage.getItem('wd-staff-token')||'';
  const request=(path,method='GET',body)=>Deli.request(path,method,body,token());
  const toast=message=>{const node=document.querySelector('#toast');node.textContent=message;node.classList.add('visible');setTimeout(()=>node.classList.remove('visible'),4000)};

  async function openStock(ingredientId,currentlySoldOut){
    content.innerHTML='<div class="modal-pad"><p class="info-line">Loading ingredient impact…</p></div>';
    if(!dialog.open)dialog.showModal();
    try{
      const [impact,list]=await Promise.all([
        request('/staff/ingredients/'+encodeURIComponent(ingredientId)+'/impact'),
        request('/staff/ingredients?limit=250'),
      ]);
      while(list.page?.has_more&&list.page.next_cursor){
        const more=await request('/staff/ingredients?limit=250&cursor='+encodeURIComponent(list.page.next_cursor));
        if(more.page?.next_cursor===list.page.next_cursor)throw Error('Could not load every ingredient. Try again.');
        list.ingredients.push(...more.ingredients);list.page=more.page;
      }
      const ingredient=impact.ingredient||{},approved=new Set(ingredient.approved_substitute_ids||[]);
      const choices=(list.ingredients||[]).filter(row=>row.id!==ingredientId);
      const affected=[...(impact.base_recipe_items||[]),...(impact.modifier_items||[])];
      const unique=[...new Map(affected.map(item=>[item.id,item])).values()];
      content.innerHTML=`<div class="modal-pad"><div class="modal-head"><h2 id="staff-dialog-title">${esc(ingredient.name||ingredientId)}</h2><button class="close" data-stock-close aria-label="Close dialog">×</button></div><form id="ingredient-outage-form" data-id="${esc(ingredientId)}"><p class="info-line">${Number((impact.base_recipe_items||[]).length)} standard recipes · ${Number((impact.modifier_items||[]).length)} items with this option. Review affected sandwiches before saving.</p><fieldset class="stock-state"><legend>Availability</legend><label><input type="radio" name="sold_out" value="false" ${currentlySoldOut?'checked':''}> Available</label><label><input type="radio" name="sold_out" value="true" ${currentlySoldOut?'':'checked'}> Unavailable</label></fieldset><label class="staff-field">Reason<input name="reason" minlength="3" maxlength="240" required value="${currentlySoldOut?'Delivery restored':'Temporarily unavailable'}"></label><label class="staff-field">Restore automatically<select name="restore_hours"><option value="0">Only when staff restores it</option><option value="1">In 1 hour</option><option value="2">In 2 hours</option><option value="4">In 4 hours</option><option value="8">In 8 hours</option><option value="24">Tomorrow</option></select></label><details class="stock-impact" open><summary>Affected items · ${unique.length}</summary><ul>${unique.map(item=>`<li>${esc(item.name)}</li>`).join('')}</ul></details><details class="stock-substitutes"><summary>Approved substitutes · ${approved.size}</summary><p>Choose alternatives you approve. Customers decide whether to use them.</p><div>${choices.map(row=>`<label><input type="checkbox" name="substitute" value="${esc(row.id)}" ${approved.has(row.id)?'checked':''}> ${esc(row.name)} <small>${esc(row.kind||'ingredient')}</small></label>`).join('')}</div></details><button class="primary full" type="submit">Save ingredient availability</button></form></div>`;
    }catch(error){content.innerHTML=`<div class="modal-pad"><div class="modal-head"><h2 id="staff-dialog-title">Unable to load ingredient</h2><button class="close" data-stock-close aria-label="Close dialog">×</button></div><p class="info-line">${esc(error.message)}</p></div>`}
  }

  document.addEventListener('click',event=>{
    const close=event.target.closest('[data-stock-close]');
    if(close){event.preventDefault();event.stopImmediatePropagation();dialog.close();return}
    const button=event.target.closest('[data-ingredient-stock]');
    if(!button)return;
    event.preventDefault();event.stopImmediatePropagation();
    openStock(button.dataset.ingredientStock,button.classList.contains('danger'));
  },true);

  document.addEventListener('submit',async event=>{
    const form=event.target.closest('#ingredient-outage-form');
    if(!form)return;
    event.preventDefault();event.stopImmediatePropagation();
    const submit=event.submitter,values=new FormData(form),soldOut=values.get('sold_out')==='true';
    const hours=Number(values.get('restore_hours')||0),reason=String(values.get('reason')||'').trim();
    if(reason.length<3)return toast('Enter a reason for this availability change.');
    submit.disabled=true;
    try{
      await request('/staff/ingredients/'+encodeURIComponent(form.dataset.id),'PATCH',{
        sold_out:soldOut,
        reason,
        unavailable_until:soldOut&&hours?new Date(Date.now()+hours*3600000).toISOString():null,
        approved_substitute_ids:soldOut?values.getAll('substitute'):[],
      });
      dialog.close();
      await window.StaffOperations?.show('ingredients');
      toast(soldOut?'Ingredient outage saved.':'Ingredient restored.');
    }catch(error){toast(error.message)}finally{if(submit.isConnected)submit.disabled=false}
  },true);
})();
