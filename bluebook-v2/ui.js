import {db,persist} from './data.js'
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const tag=(label,tone='neutral')=>'<span class="tag '+esc(tone)+'">'+esc(label)+'</span>'
export function button(label,callback,style=''){
 const b=document.createElement('button');b.type='button';b.className='btn '+style;b.textContent=label;b.onclick=callback;return b
}
export function go(route,id=''){
 const hash='#/'+route+(id?'/'+encodeURIComponent(id):'')
 if(hash===location.hash)refresh();else location.hash=hash
}
export function refresh(){window.dispatchEvent(new Event('workspace-refresh'))}
let timer
export function toast(message){
 const box=document.querySelector('#toast');box.textContent=message;box.hidden=false;clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,3400)
}
export function save(action,subject,details=''){
 db.audit.unshift({at:new Date().toISOString(),action,subject,details,actor:'Local operator'})
 const result=persist();refresh();result.then(()=>{if(!document.body.dataset.saving)toast(action+' · Saved')});return result
}
export function modal(title,html,onSubmit,submitLabel='Save'){
 const d=document.createElement('dialog')
 d.setAttribute('aria-label',title)
 d.innerHTML='<form><header><h2>'+esc(title)+'</h2><button type="button" aria-label="Close" data-dismiss>×</button></header><section class="form-content">'+html+'</section><p class="error" role="alert" hidden></p><footer><button type="button" data-dismiss>Cancel</button><button class="primary" type="submit">'+esc(submitLabel)+'</button></footer></form>'
 document.body.append(d);d.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=()=>d.close())
 d.onclose=()=>d.remove()
 d.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();d.close()}})
 d.querySelector('form').onsubmit=async e=>{
 e.preventDefault();const form=e.currentTarget
 try{if(await onSubmit(new FormData(form),form)!==false)d.close()}
 catch(error){const out=d.querySelector('.error');out.textContent=error.message;out.hidden=false}
 }
 d.showModal();d.querySelector('input:not([type=hidden]),select,textarea')?.focus();return d
}
