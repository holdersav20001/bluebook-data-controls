import {qualityIncident} from './rules.js'
import {db,controlJobs} from './data.js'
import {esc,button,go,toast,save,modal,tag} from './ui.js'
import {grid} from './grid.js'
import {render as catalogue} from './catalogue.js'
import {render as operations} from './operations.js'
import {render as admin} from './admin.js'
const $=s=>document.querySelector(s)
const groups={
 Operations:['overview','incidents','investigations','jobs','runs'],
 Catalogue:['files','attributes','controls','links','tags','lineage'],
 Governance:['coverage','approvals','changes','audit'],
 Administration:['teams','notifications']
}
const names={files:'File specifications',overview:'Status changes',controls:'Data controls',links:'Control links',changes:'Change requests',audit:'Audit history'}
const title=k=>names[k]||k[0].toUpperCase()+k.slice(1)
const paths={
 overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 incidents:'M12 3 2 21h20L12 3Zm0 6v5m0 3v.5',
 investigations:'M15 15 21 21M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0',
 jobs:'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4M9 16v4',
 runs:'M5 4v16l15-8Z',
 files:'M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6',
 attributes:'M3 4h18v16H3zM3 9h18M9 9v11m6-11v11',
 controls:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
 links:'M9 15l6-6M8 11l-3 3a4 4 0 0 0 6 6l3-3m2-4 3-3a4 4 0 0 0-6-6l-3 3',
 tags:'M3 3h9l10 10-9 9L3 12ZM8 7v1',
 lineage:'M3 3h7v6H3zM14 15h7v6h-7zM6 9v9h8M10 6h8v9',
 coverage:'M3 20h18M5 16v-5m7 5V4m7 12V8',
 approvals:'M4 12l5 5L20 5',changes:'M5 19l1-5L17 3l4 4-11 11-5 1ZM14 6l4 4',
 audit:'M3 11a9 9 0 1 1 3 8M3 5v6h6m3-4v6l3 2',
 teams:'M4 21v-2a6 6 0 0 1 12 0v2M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0m3-3q6 4 0 7m1 3q4 1 4 6',
 notifications:'M5 16V9a7 7 0 0 1 14 0v7l2 2H3zm5 5h4',
 collapse:'M3 4h18v16H3zM9 4v16',focus:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 shrink:'M9 4v5H4m11-5v5h5m-5 11v-5h5M9 20v-5H4'}
const icon=k=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
const pref=k=>'b2-'+k
const get=k=>localStorage.getItem(pref(k)),set=(k,v)=>localStorage.setItem(pref(k),v)
const shell=$('#shell'), layout=$('#layout')
let instance,route,view,selected,activeFilter,group
function navigation(){
 const favorites=JSON.parse(get('pins')||'[]').filter(k=>Object.values(groups).flat().includes(k))
 const list=favorites.length?{Pinned:favorites,...groups}:groups
 $('nav').innerHTML=Object.entries(list).map(([name,items])=>'<section><button class="group" aria-expanded="'+(get(name)!=='hide')+'">'+name+'</button>'+items.map(k=>'<a href="#/'+k+'" title="'+title(k)+'" '+(route===k?'aria-current="page"':'')+'>'+icon(k)+'<span>'+title(k)+'</span>'+'</a>').join('')+'</section>').join('')
 document.querySelectorAll('.group').forEach(b=>b.onclick=()=>{const hide=b.getAttribute('aria-expanded')==='true';set(b.textContent,hide?'hide':'show');b.setAttribute('aria-expanded',String(!hide))})
 $('#crumb').innerHTML=group+' <span>/</span> <b>'+title(route)+'</b>'
 const pin=button(favorites.includes(route)?'★':'☆',()=>{set('pins',JSON.stringify(favorites.includes(route)?favorites.filter(k=>k!==route):[...favorites,route]));navigation()},'pin')
 pin.title='Pin or unpin current view';$('#crumb').append(pin)
}
document.addEventListener('click',e=>{
 const a=e.target.closest('nav a')
 if(!a||e.ctrlKey||e.metaKey)return
 const destination=a.hash.slice(2)
 const saved=sessionStorage.getItem('query-'+destination)
 if(saved&&destination!==route){e.preventDefault();location.hash=a.hash+'?'+saved}
})
function address(id){
 const q=location.hash.split('?')[1]
 history.replaceState(null,'','#/'+route+(id?'/'+encodeURIComponent(id):'')+(q?'?'+q:''))
}
function choose(row){
 selected=row?.id||'';address(selected);instance?.select(selected)
 layout.classList.toggle('open',!!row)
 if(!row)return
 $('#close').textContent='← '+(view.records?'Tracked incidents':title(route))
 $('#detail').replaceChildren();$('#detail').scrollTop=0
 $('#panel strong').textContent=String(route==='attributes'?row.id:row.name||row.id)
 $('#panel>header .record-edit')?.remove()
 const edit=view.rowAction?.(row)
 if(edit)$('#panel>header').append(button(edit.label,edit.run,'primary record-edit'))
 view.inspector?.(row,$('#detail'))
 const heading=$('#detail > h3:first-child, #detail > h2:first-child')
 if(heading?.textContent===$('#panel strong').textContent)heading.remove()
}
$('#grid').addEventListener('grid-filters',e=>{
 if(route!=='attributes')return
 const f=db.files.find(x=>x.name===e.detail.file)
 $('h1').textContent=f?'Attributes · '+f.name:view.title
 $('#subtitle').textContent=f?[f.source||'File',f.location||f.name,'Version '+f.version,f.status].join(' · '):view.subtitle
 $('#actions').replaceChildren(...(f?[button('Open specification',()=>go('files',f.name)),button('Open control job',()=>go('jobs','check-'+f.name),'primary')]:view.actions||[]))
})
function refresh(){
 const parts=location.hash.slice(2).split('?')[0].split('/')
 const last=route
 const oldScroll=$('.bb-grid__scroll')
 if(last&&oldScroll)sessionStorage.setItem('scroll-'+last,JSON.stringify([oldScroll.scrollTop,oldScroll.scrollLeft]))
 route=parts[0]||'overview'
 group=Object.keys(groups).find(g=>groups[g].includes(route))
 if(!group){go('overview');return}
 selected=decodeURIComponent(parts[1]||'')
 if(last!==route){activeFilter=null;shell.classList.remove('focused','mobile-open')}
 instance?.destroy();instance=null;$('#grid').replaceChildren()
 navigation()
 if(!location.hash)address('')
 if(route!=='incidents'||!location.hash.includes('records='))sessionStorage.setItem('query-'+route,location.hash.split('?')[1]||'')
 document.title=title(route)+' · Bluebook'
 const render=route==='lineage'||group==='Operations'?operations:route==='audit'||group==='Administration'?admin:catalogue
 view=render(route,selected)
 view.filters ||= []
 if(route==='files'){
   const widths={source:128,domain:115,owner:145,criticality:96,attributeCount:78,coverage:115,kind:110,classification:130,status:110,tags:145}
   for(const c of view.columns){
     if(widths[c.key])c.width=widths[c.key]
     if(c.key==='coverage'){
       c.render=r=>{
         const [covered,total]=r.coverage.split('/').map(Number)
         return '<span class="meter"><i style="width:'+100*covered/(total||1)+'%"></i></span> '+esc(r.coverage)
       }
     }
   }
 }
 for(const key of ['tags','inherited']){
   if(view.columns.some(c=>c.key===key)&&!view.filters.includes(key))view.filters.push(key)
 }
 $('h1').textContent=view.title;$('#subtitle').textContent=view.subtitle||''
 $('#actions').replaceChildren(...(view.actions||[]))
 const metrics=$('#metrics');metrics.replaceChildren()
 for(const m of view.metrics||[]){
 const b=button('',()=>{if(m.run)return m.run();if(!m.filter)return
 activeFilter=activeFilter===m.label?null:m.label
 instance.filter(activeFilter?m.filter:{})
 for(const el of metrics.children)el.classList.toggle('chosen',el.dataset.label===activeFilter)
 },'metric '+(m.tone||'neutral'))
 b.dataset.label=m.label;b.innerHTML='<span>'+esc(m.label)+'</span><b>'+esc(m.value)+'</b>'
 if(!m.filter&&!m.run)b.onclick=()=>{instance.filter({});activeFilter=null;for(const el of metrics.children)el.classList.remove('chosen')}
 metrics.append(b)
 }
 if(view.records){
   if(!location.hash.includes('records='))history.replaceState(null,'',location.hash+(location.hash.includes('?')?'&':'?')+'records=1')
   const graph=new Map()
   for(const job of db.jobs)for(const input of job.inputs){
    if(!graph.has(input))graph.set(input,[])
    graph.get(input).push(job.output)
   }
   for(const row of view.rows){
    const affected=new Set(graph.get(row.file))
    for(const f of affected)for(const child of graph.get(f)||[])affected.add(child)
    row.impact=affected.size
   }
   view.columns.splice(4,0,{key:'impact',label:'Downstream',width:116,render:r=>'<span class="meter impact"><i style="width:'+Math.min(100,r.impact*100/3)+'%"></i></span> '+r.impact})
 }
 const row=selected?view.rows.find(x=>x.id===selected)||(route==='jobs'?view.rows.find(x=>x.producer?.id===selected):undefined)||(route==='investigations'?view.rows.find(x=>x.incidentId===selected):undefined):undefined
 instance=grid($('#grid'),{...view,route:view.records?'tracked':route,selectedId:row?.id,onSelect:r=>{if(!r)return choose();history.pushState(null,'',location.href);choose(r);$('#close').focus()}})
 choose(row)
 const url=new URL(location.href)
 if(url.searchParams.has('edit')){
   const code=url.searchParams.get('edit')
   url.searchParams.delete('edit')
   history.replaceState(null,'',url)
   const edit=row&&view.rowAction?.(row)
   if(edit&&edit.code===code)edit.run()
 }
 const [y,x]=JSON.parse(sessionStorage.getItem('scroll-'+route)||'[0,0]')
 const scroller=$('.bb-grid__scroll')
 if(scroller)scroller.scrollTo(x,y)
 if(row&&scroller&&!location.hash.includes('?')&&!$('.bb-grid__row[aria-selected=true]')){
   const index=view.rows.indexOf(row)
   scroller.scrollTop=Math.max(0,index*40-scroller.clientHeight/3)
 }
}
$('#close').onclick=()=>{choose();$('.bb-grid__scroll')?.focus()}
$('#focus').innerHTML=icon('focus')
$('#focus').onclick=()=>{shell.classList.toggle('focused')}
$('#collapse').innerHTML=icon('collapse')
shell.classList.toggle('compact',get('compact')==='true')
$('#collapse').onclick=()=>{if(innerWidth<800)shell.classList.toggle('mobile-open');else set('compact',shell.classList.toggle('compact'))}

$('#search').insertAdjacentHTML('afterbegin',icon('investigations'))
function search(){
 const d=modal('Search workspace','<input type="search" placeholder="File, attribute, code, job or incident" aria-label="Search workspace"><div id="matches"></div>',()=>{d.querySelector('#matches a')?.click()},'Open first match')
 const input=d.querySelector('input'),list=d.querySelector('#matches')
 const items=Object.values(groups).flat().map(k=>[k,'',title(k)])
 for(const k of ['files','controls','links','incidents','jobs','runs','investigations'])for(const x of k==='jobs'?controlJobs():k==='incidents'?db.incidents.filter(qualityIncident):db[k])items.push([k,x.id,[x.id,x.title||x.file||'',x.name!==x.id?x.name:'',x.field,x.controlCode,x.tags?.join(' ')].filter(Boolean).join(' · ')])
 for(const f of db.files)for(const a of f.attributes)items.push(['attributes',f.name+'.'+a.name,f.name+'.'+a.name+' '+(a.tags||[]).join(' ')])
 input.oninput=()=>{const q=input.value.trim().toLowerCase();list.innerHTML=items.filter(x=>x[2].toLowerCase().includes(q)).slice(0,35).map(([k,id,label])=>'<a href="#/'+k+(id?'/'+encodeURIComponent(id):'')+'">'+icon(k)+'<span>'+esc(label)+'</span><small>'+title(k)+'</small></a>').join('')||'No matching records'}
 list.onclick=e=>{if(e.target.closest('a'))d.close()};input.oninput()
}
$('#search').onclick=search
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]'))return
 if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();search()}
 if(e.key==='Escape'){if(selected)choose();shell.classList.remove('focused','mobile-open')}
})
window.addEventListener('hashchange',refresh);window.addEventListener('workspace-refresh',refresh)
refresh()
