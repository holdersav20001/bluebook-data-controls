import {migrate} from './rules.js'
const response=await fetch('/state')
if(!response.ok)throw Error('Could not load the workspace.')
export const {db,revision}=await response.json()
migrate(db.controls)
let version=revision, pending=Promise.resolve(),failed=false
const snapshot=()=>Object.fromEntries(Object.entries(db).map(([k,v])=>[k,JSON.stringify(v)]))
let previous=snapshot()
export const profiles=await (await fetch('/profiles')).json()
for(const run of db.runs)if(profiles[run.id]){
 Object.defineProperty(run,'manifests',{value:profiles[run.id],enumerable:false})
}
setInterval(async()=>{
 if(document.hidden||document.querySelector('dialog[open]')||document.body.dataset.saving||failed)return
 try{
 const remote=await (await fetch('/revision')).json()
 if(remote!==version&&!document.querySelector('dialog[open]')&&!document.body.dataset.saving){
 const current=await (await fetch('/state')).json()
 if(document.querySelector('dialog[open]')||document.body.dataset.saving||current.revision<=version)return
 Object.assign(db,current.db);migrate(db.controls);version=current.revision;previous=snapshot()
 for(const run of db.runs)if(profiles[run.id])Object.defineProperty(run,'manifests',{value:profiles[run.id],enumerable:false})
 window.dispatchEvent(new Event('workspace-refresh'))
 }
 }catch{}
},20000)
export function persist(){
 const next=snapshot(), changes=Object.entries(next).filter(([k,v])=>previous[k]!==v).map(([k,v])=>JSON.stringify(k)+':'+v).join(',')
 previous=next
 document.body.dataset.saving='true'
 const job=pending=pending.then(async()=>{
 if(failed)return
 try{
 const r=await fetch('/state',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"revision":'+version+',"changes":{'+changes+'}}'})
 if(!r.ok)throw Error(r.status===409?'Another session saved changes first.':'Storage unavailable.')
 version=(await r.json()).revision
 if(job===pending)delete document.body.dataset.saving
 }catch(error){
 failed=true
 const d=document.createElement('dialog')
 d.innerHTML='<h2>Changes could not be saved</h2><p></p><button class="primary">Reload saved workspace</button>'
 d.querySelector('p').textContent=error.message+' Reload to discard unsaved changes and get the latest records.'
 d.oncancel=e=>e.preventDefault()
 d.querySelector('button').onclick=()=>{delete document.body.dataset.saving;location.reload()}
 document.body.append(d);d.showModal()
 }
 })
 return job
}
window.addEventListener('beforeunload',e=>{if(document.body.dataset.saving){e.preventDefault();e.returnValue=true}})

export const sourceTypes=['File','Oracle','PostgreSQL','Amazon S3','Other table']
export function controlJobs(){
 const links=new Map()
 for(const l of db.links){
   if(!links.has(l.file))links.set(l.file,[])
   links.get(l.file).push(l)
 }
 return db.files.map(f=>{
   const producer=db.jobs.find(j=>j.output===f.name)
   const assignments=links.get(f.name)||[]
   const id='check-'+f.name
   const latest=db.runs.find(r=>r.job===id)
   return {id,name:f.name,output:f.name,source:f.source||'File',location:f.location||f.name,
     owner:f.owner,producer,assignments,approved:assignments.filter(l=>l.active&&l.status==='Approved').length,
     pending:assignments.filter(l=>l.active&&l.status==='Pending').length,
     status:f.status==='Retired'?'Retired':latest?.status||'Ready'}
 })
}
