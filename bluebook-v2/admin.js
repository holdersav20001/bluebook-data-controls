import {qualityIncident} from './rules.js'
import {db} from './data.js'
import {button,esc,modal,save,tag,go} from './ui.js'
const column=(key,label,width)=>({key,label,width})
const options=arr=>arr.map(x=>'<option>'+esc(x)+'</option>').join('')
export function render(route){
 if(route==='audit')return {title:'Audit history',subtitle:'Local workspace changes · UTC',rows:db.audit.map((x,i)=>({...x,id:x.at+'-'+i,at:x.at.slice(0,19).replace('T',' ')})),columns:[column('at','Recorded',175),column('actor','Operator',145),column('action','Action',210),column('subject','Record',210),column('details','Details',340)],filters:['actor','action'],inspector(x,e){e.innerHTML='<h2>'+esc(x.action)+'</h2><p>'+esc(x.subject)+'</p><p>'+esc(x.details)+'</p><p class="muted">'+esc(x.actor)+' · '+esc(x.at)+' UTC</p>'}}
 if(route==='teams')return {title:'Teams',subtitle:'Ownership across the catalogue and incident queue',actions:[button('Add team',()=>modal('Add team','<label>Team name<input name="team" required maxlength="60"></label>',fd=>{
 const name=fd.get('team').trim();if(!name||db.teams.some(x=>x.toLowerCase()===name.toLowerCase()))throw Error('Enter a unique team name')
 db.teams.push(name);save('Added team',name)
 }),'primary')],rows:db.teams.map(id=>({id,files:db.files.filter(f=>f.owner===id).length,jobs:db.files.filter(j=>j.owner===id).length,issues:db.incidents.filter(qualityIncident).filter(i=>i.owner===id&&!['Closed','Resolved'].includes(i.status)).length})),columns:[column('id','Team',220),column('files','Files',120),column('jobs','Jobs',120),column('issues','Open incidents',140)],inspector(r,e){e.append(button('View files',()=>location.hash='/files?owner='+encodeURIComponent(r.id)),button('View incidents',()=>location.hash='/incidents?records=1&owner='+encodeURIComponent(r.id)))}}
 const alerts=db.incidents.filter(qualityIncident).filter(x=>!['Closed','Resolved'].includes(x.status)).map(x=>({...x,read:db.notifications.includes(x.id)?'Read':'Unread'}))
 return {title:'Notifications',subtitle:'Local incident inbox · '+alerts.filter(x=>x.read==='Unread').length+' unread',rows:alerts,columns:[column('id','Incident',135),column('title','Notification',300),column('owner','Team',160),column('priority','Priority',115),column('read','Receipt',110)],filters:['priority','read','owner'],bulk:[{label:'Mark read',run(rows){db.notifications=[...new Set([...db.notifications,...rows.map(x=>x.id)])];save('Read notifications',rows.length+' incidents')}}],inspector(r,e){e.append(button('Open incident',()=>go('incidents',r.id)))}}
}
