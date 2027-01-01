import {readFileSync} from 'node:fs'
const {seedFiles,seedControls,seedLinks,profiles,runs:baseRuns}=JSON.parse(readFileSync(new URL('./fixtures.json',import.meta.url),'utf8'))
export {profiles}
const teams=['Policy data','Claims operations','Finance','Underwriting','Reference data','Ingestion']
const domains=['Policy','Claims','Finance','Underwriting','Reference','Distribution','Compliance','Reinsurance']
const products=['motor','property','marine','aviation','casualty','life','travel','commercial','engineering','health']
const stages=['source','clean','enriched','report']
const labels=['Business key','Critical data element','Personal data','Financial','Monetary','Business date','Foreign key','Controlled vocabulary','Sensitive','Identifier','Regulatory','Confidential','Internal','Reconciliation required']
function enrich(f,i){
 const domain=i<8?'Policy':domains[Math.floor((i-8)/40)]
 const owner=teams[i<8?0:Math.floor((i-8)/40)%teams.length]
 return {...f,id:f.name,domain,owner,criticality:'Tier '+(i%3+1),tags:[i%5?'Internal':'Regulatory'],attributes:f.attributes.map(a=>({...a,tags:a.name==='policy_number'?labels.slice(0,2):a.name==='holder_name'?['Personal data','Sensitive']:a.name.includes('premium')?['Financial','Monetary']:a.name.includes('date')?['Business date']:a.name.endsWith('_id')?['Foreign key']:a.name.endsWith('status')?['Controlled vocabulary']:[]}))}
}
export function seed(){
 const files=seedFiles.map(enrich),links=structuredClone(seedLinks),controls=seedControls.map(c=>({...c,id:c.code,tags:[]}))
 const jobs=[]
 for(const [i,inputs] of [['fact_policy_source','dim_policy','dim_holder'],['fact_policy_clean','dim_product','dim_date'],['fact_policy_enriched','dim_policy','dim_product']].entries()){
 const name='etl'+(i+1);jobs.push({id:name,name,inputs,output:files[i+1].name,status:'Success',owner:teams[0]})}
 for(const domain of domains)for(const product of products){
 const prefix='fact_'+domain.toLowerCase()+'_'+product+'_'
 for(const [j,stage] of stages.entries()){
 const f=enrich({...structuredClone(seedFiles[j]),name:prefix+stage},files.length)
 files.push(f)
 if(j){const name='build_'+f.name.slice(5);jobs.push({id:name,name,owner:f.owner,inputs:[prefix+stages[j-1],j===1?'dim_holder':'dim_product'],output:f.name,status:'Success'})}
 }}
 for(const domain of domains)for(const product of products.slice(0,5))for(const i of [0,1,4,5,6]){
 const code='DC-'+String(controls.length+1).padStart(3,'0'),c=structuredClone(seedControls[i])
 controls.push({...c,code,id:code,name:domain+' '+product+' · '+c.name,tags:[domain],status:controls.length%23?'Approved':'Pending'})
 }
 for(const [i,f] of files.entries()){
 if(i<8||i%13===0)continue
 for(const [k,idx] of [0,1,2].entries()){
 const base=seedLinks[[0,4,2][idx]],c=controls[8+Math.floor((i-8)/8)*5+[0,1,3][k]]
 const id='link-'+String(links.length+1).padStart(4,'0')
 const field=k===2?f.attributes.find(a=>a.dataType==='double').name:f.attributes[0].name
 links.push({...structuredClone(base),id,file:f.name,field,controlCode:c.code,revision:1,status:c.status==='Pending'||i%19===0?'Pending':'Approved',history:[{revision:1,action:'Created',actor:'Seed',at:base.createdAt}]})
 }}
 const time=Date.now(),iso=ms=>new Date(time-ms).toISOString()
 const deliveries=files.map((f,i)=>({id:'D-'+(1000+i),file:f.name,owner:f.owner,expected:iso((i+30)*60000),received:i%49===8||i%61===12?null:iso((i+30+(i%17===4?-15:3))*60000),status:i%49===8?'Missing':i%61===12?'Overdue':i%17===4?'Late':'On time'}))
 const blocked=new Set(deliveries.filter(d=>!d.received).map(d=>d.file))
 for(const j of jobs)if(j.inputs.some(x=>blocked.has(x))){j.status='Blocked';blocked.add(j.output)}
 const incidents=[],runs=[]
 function incident(file,title,priority,linkId='',job=''){
 const n=incidents.length
 incidents.push({id:'INC-'+(1042+n),file,title,priority,linkId,job,owner:files.find(f=>f.name===file).owner,status:'Open',createdAt:iso((n*8+12)*60000)})}
 for(const d of deliveries)if(!d.received)incident(d.file,d.status+' delivery','Critical','',jobs.find(j=>j.inputs.includes(d.file))?.id||'')
 runs.push(...structuredClone(baseRuns))
 for(const x of runs[0].results)if(x.status!=='Green')incident(x.file,controls.find(c=>c.code===x.code).name+' · '+x.field,x.status==='Red'?'High':'Medium',x.linkId,jobs.find(j=>j.output===x.file)?.id||'')
 const approved=links.filter(l=>l.status==='Approved')
 for(let day=0;day<7;day++)for(const [i,j] of jobs.entries()){
 const date=iso(day*86400000).slice(0,10)
 if(!day&&i%71===22&&j.status==='Success'){j.status='Failed';incident(j.output,'Job failed','High','',j.id)}
 const status=day?'Success':j.status
 const results=status==='Success'?approved.filter(l=>l.file===j.output||(j.inputs[0].endsWith('_source')&&l.file===j.inputs[0])).map((l,k)=>{
 const rate=(i+day+k)%47===10?84:(i+day+k)%31===12?93:100
 if(!day&&rate<95)incident(l.file,'Quality breach · '+l.field,rate<90?'High':'Medium',l.id,j.id)
 return {linkId:l.id,code:l.controlCode,file:l.file,field:l.field,rate,status:rate<90?'Red':rate<95?'Amber':'Green'}
 }):[]
 runs.push({id:'RUN-'+date.replaceAll('-','')+'-'+(500000+i),job:j.id,date,duration:status==='Blocked'?'—':(1+(i%59)/10).toFixed(2)+' s',status,results})
 }
 return {files,controls,links,jobs,runs,deliveries,incidents,investigations:[],notes:[],teams,tags:[...labels,...domains],audit:[],schedules:[],notifications:[],seededAt:iso(0)}
}
