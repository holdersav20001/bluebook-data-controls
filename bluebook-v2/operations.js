import {datasetExceptions,qualityHistory,qualityIncident,comparableGreen,targetKey,compile,versionFor} from './rules.js'
import {db,controlJobs} from './data.js';
import {esc, tag, button, go, save, modal} from './ui.js';

const field = (label, name, value = '', type = 'text') => `<label>${esc(label)}<input required name="${name}" type="${type}" value="${esc(value)}"></label>`;
const select = (label, name, entries, active) => `<label>${esc(label)}<select name="${name}">${entries.map(entry => `<option${entry === active ? ' selected' : ''}>${esc(entry)}</option>`).join('')}</select></label>`;
const text = (label, name) => `<label>${esc(label)}<textarea name="${name}" rows="4" required></textarea></label>`;
const code = value => `<code class="mono">${esc(value || '—')}</code>`;
const priorityOrder = {Critical: 0, High: 1, Medium: 2};
const tone = value => ({
  Critical: 'red', High: 'amber', Medium: 'blue', Missing: 'red', Late: 'amber',
  'On time': 'green', Overdue: 'red', Success: 'green', Failed: 'red', Blocked: 'amber',
  Green: 'green', Amber: 'amber', Red: 'red', Resolved: 'green', Monitoring: 'blue',
}[value] ?? 'neutral');
const column = (key, label, width, render) => ({key, label, width, render});
const statusColumn = (key = 'status', label = 'Status', width = 115) => column(key, label, width, row => tag(row[key], tone(row[key])));
const nameColumn = (key, label, width) => column(key, label, width, row => code(row[key]));
const table = (headings, rows, empty = 'No records.') => rows.length
  ? `<div class="table-wrap"><table class="mini"><thead><tr>${headings.map(heading => `<th scope="col">${esc(heading)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  : `<p class="muted">${esc(empty)}</p>`;
const facts = values => `<dl class="facts">${values.map(([key, value]) => `<dt>${esc(key)}</dt><dd>${value ?? '—'}</dd>`).join('')}</dl>`;
const section = (title, content) => `<section class="stack"><h3>${esc(title)}</h3>${content}</section>`;
const when = value => esc(value?.slice(0, 16).replace('T', ' ') || '—');
const now = () => new Date().toISOString();
const nextId = (prefix, records) => `${prefix}-${String(Math.max(0, ...records.map(row => Number(row.id?.split('-').at(-1)) || 0)) + 1).padStart(3, '0')}`;
const findIncident = id => db.incidents.find(record => record.id === id);
const fileFor = id => db.files.find(file => file.name === id);
const jobFor = id => db.jobs.find(job => job.id === id || job.name === id);
const runFor = id => db.runs.find(run => run.id === id);
const incidentJob = incident => controlJobs().find(j=>j.output===incident.file);
const recentRuns = () => [...db.runs].sort((a,b)=>b.date.localeCompare(a.date))
const latestResult = incident => (incident.runId ? [runFor(incident.runId)] : recentRuns())
  .flatMap(run => run?.results ?? []).find(result => incident.linkId ? result.linkId === incident.linkId : result.file === incident.file);
const sortPriority = (a, b) => Number(a.status === 'Resolved') - Number(b.status === 'Resolved')
  || (priorityOrder[a.priority] ?? 3) - (priorityOrder[b.priority] ?? 3)
  || String(b.createdAt).localeCompare(String(a.createdAt));

function actions(element, ...buttons) {
  const region = document.createElement('div');
  region.className = 'tabs';
  region.append(...buttons);
  element.append(region);
}

const activeTabs = new Map();
function tabbed(element, views, id) {
  const nav = document.createElement('div');
  const body = document.createElement('div');
  nav.className = 'tabs';
  body.className = 'stack';
  const controls = Object.entries(views).map(([label, view]) => button(label, () => renderView(view, label)));
  function renderView(view, label) {
    activeTabs.set(id, label);
    controls.forEach(control => {
      const active = control.textContent === label;
      control.classList.toggle('active', active);
      control.setAttribute('aria-pressed', String(active));
    });
    body.replaceChildren();
    view(body);
  }
  nav.append(...controls);
  element.append(nav, body);
  const label = activeTabs.get(id) || Object.keys(views)[0];
  const view = views[label];
  renderView(view, label);
}

function upstream(file, seen = new Set()) {
  if (!file || seen.has(file)) return seen;
  seen.add(file);
  for (const job of db.jobs.filter(item => item.output === file)) {
    for (const input of job.inputs ?? []) upstream(input, seen);
  }
  return seen;
}

function downstream(file) {
  return [...new Set(db.jobs.map(job => job.output).filter(output => output !== file && upstream(output).has(file)))];
}

function correlate(incident) {
  const path = upstream(incident.file);
  const related = db.incidents.filter(qualityIncident).filter(other => other.id !== incident.id && other.status !== 'Resolved'
    && (incident.runId && other.runId ? incident.runId === other.runId
      : other.createdAt?.slice(0, 10) === incident.createdAt?.slice(0, 10))
    && (path.has(other.file) || upstream(other.file).has(incident.file)));
  return related.sort(sortPriority);
}

function openNotes(type, id) {
  return db.notes.filter(note => note.subject === id && note.type === type);
}

function notesHtml(notes, fallback = 'No notes recorded.') {
  return notes.length ? notes.map(note => `<article class="note"><strong>${esc(note.author || 'Local operator')}</strong> <small>${when(note.at)}</small><p style="white-space:pre-wrap">${esc(note.text)}</p></article>`).join('')
    : `<p class="muted">${esc(fallback)}</p>`;
}

function addNote(type, id) {
  return button('Add note', () => modal('Add note', text('Shift note', 'note'), data => {
    const note = String(data.get('note')).trim();
    if (!note) throw Error('Write a note before saving.');
    db.notes.unshift({id: nextId('NOTE', db.notes), type, subject: id, text: note, author: 'Local operator', at: now()});
    save('Added note', id, note);
  }, 'Add note'));
}

function assign(incident) {
  const teams = [...new Set(['Unassigned', ...db.teams, incident.owner || 'Unassigned'])];
  return button('Assign', () => modal('Assign incident', select('Owner', 'owner', teams, incident.owner), data => {
    incident.owner = data.get('owner');
    save('Assigned incident', incident.id, incident.owner);
  }, 'Assign'));
}

function changeIncident(incident) {
  return button('Change status', () => modal('Change incident status',
    select('Status', 'status', ['Open', 'Investigating', 'Monitoring', 'Resolved'], incident.status) + text('Reason', 'reason'), data => {
      const reason = String(data.get('reason')).trim();
      if (!reason) throw Error('Enter a reason for the change.');
      incident.status = data.get('status');
      db.notes.unshift({id: nextId('NOTE', db.notes), type: 'incident', subject: incident.id, text: reason, author: 'Local operator', at: now()});
      save('Changed incident status', incident.id, `${incident.status} · ${reason}`);
    }));
}

function inspectIncident(row, element) {
  const incident = findIncident(row.incidentId || row.id);
  if (!incident) return;
  const result = incident.linkId ? latestResult(incident) : null;
  const job = incidentJob(incident);
  const related = correlate(incident);

  const investigation = db.investigations.find(item => item.incidentId === incident.id);
  element.innerHTML = `<div class="stack"><p>${code(incident.id)} ${tag(incident.priority, tone(incident.priority))}</p><h2>${esc(incident.title)}</h2>
    ${facts([['Status', tag(incident.status, tone(incident.status))], ['Owner', esc(incident.owner || 'Unassigned')], ['Dataset', code(incident.file)], ['Raised', when(incident.createdAt)], ['Control job', esc(job?.id || '—')], ['Latest result', result ? `${tag(result.status, tone(result.status))} ${esc(result.rate)}%` : '—']])}</div>`;
  const links = [];
  if (incident.file && fileFor(incident.file)) links.push(button('Open file', () => go('files', fileFor(incident.file).id)));
  if (job) links.push(button('Open job', () => go('jobs', job.id)));
  if (incident.runId) links.push(button('Open run', () => go('runs', incident.runId)));
  actions(element, assign(incident), changeIncident(incident));
  actions(element, button(investigation ? 'Open investigation' : 'Investigate', () => go('investigations', investigation?.id || incident.id), 'primary'), ...links);
  element.insertAdjacentHTML('beforeend', section('Upstream signals', table(['Signal', 'Dataset', 'Status'],
    related.map(item => [code(item.id), code(item.file), tag(item.status, tone(item.status))]), 'No correlated incidents in this batch.'))
    + section('Downstream impact', downstream(incident.file).map(code).join('<br>') || '<p class="muted">No downstream datasets.</p>')
    + section('Operator notes', notesHtml(openNotes('incident', incident.id))));
  actions(element, ...related.map(item => button(item.id, () => go('incidents', item.id))), addNote('incident', incident.id));
}

function age(incident){
 const mins=Math.max(0,Math.floor((Date.now()-Date.parse(incident.createdAt))/60000))
 return mins<60?mins+'m':Math.floor(mins/60)+'h '+mins%60+'m'
}
const incidentColumns = [nameColumn('id', 'Incident', 110), column('title', 'Exception', 215),
  statusColumn('priority', 'Priority', 102), nameColumn('file', 'Dataset', 252), column('owner', 'Owner', 135), column('createdAt','Age',78,r=>age(r)),statusColumn()];
function incidents(selectedId){
  if(findIncident(selectedId)||new URLSearchParams(location.hash.split('?')[1]).has('records')) return incidentRecords()
  const rows=datasetExceptions(db.runs)
  const owners=new Map(db.files.map(f=>[f.name,f.owner]))
  const cases=new Map(db.investigations.map(i=>[i.changeId,i]))
  for(const r of rows){
    r.owner=owners.get(r.file)||'Unassigned'
    r.cases=[r.fileScope,...r.attributes].filter(s=>cases.has(s.id)).length
    r.fields=r.attributes.filter(s=>s.exceptions).map(s=>s.field)
  }
  const total=k=>rows.reduce((sum,r)=>sum+r[k],0)
  const metric=(label,value,tone)=>({label,value,tone})
  return {title:'Incidents',subtitle:'One row per run and dataset with Amber or Red controls. Changes count file and attribute transitions separately.',
    actions:[button('Tracked incidents',()=>go('incidents?records=1')),button('Investigations',()=>go('investigations'))],
    metrics:[metric('Dataset runs',rows.length),metric('Datasets',new Set(rows.map(r=>r.file)).size),metric('Exceptions',total('exceptions')),
      metric('Red controls',total('red'),'red'),metric('Amber controls',total('amber'),'amber'),metric('Status changes',total('changes'))],
    rows,columns:[column('date','Run date',119),nameColumn('file','Dataset',265),
      column('exceptions','Exceptions',122,r=>'<b>'+r.exceptions+'</b> of '+r.total),
      column('red','Red',82,r=>r.red?tag(r.red,'red'):'0'),column('amber','Amber',92,r=>r.amber?tag(r.amber,'amber'):'0'),
      column('transition','File status',171,r=>scopeStatus(r.fileScope)),
      column('affected','Affected attributes',164),column('changes','Status changes',144),column('cases','Investigations',133),
      column('total','Controls',100),column('green','Green',90),column('unscored','Unscored',108),column('owner','Owner',145),
      nameColumn('run','Run ID',218),column('fields','Attributes in exception',240,r=>esc(r.fields.join(', ')||'—'))],
    filters:['date','file','transition','fields','owner','red','amber','cases'],inspector:inspectDataset}
}

function scopeStatus(scope){
  const current=scope.current.status
  if(!current)return tag('Unscored')
  return (scope.changed?color(scope.previous.status)+' → ':'')+color(current)
}

function inspectDataset(row,element){
  const scopes=[row.fileScope,...[...row.attributes].sort((a,b)=>b.red-a.red||b.amber-a.amber||Number(b.changed)-Number(a.changed))]
  const cases=new Map(db.investigations.map(i=>[i.changeId,i]))
  const resultKey=r=>JSON.stringify([r.field,r.linkId||r.code])
  const before=new Map((row.fileScope.previous?.results||[]).map(r=>[resultKey(r),r]))
  const link=(route,id,label)=>'<a href="#/'+route+'/'+encodeURIComponent(id)+'">'+esc(label)+'</a>'
  const value=r=>r?color(r.status)+' '+(r.rate==null?'':esc(r.rate)+'%'):'—'
  const controls=new Map(db.controls.map(c=>[c.code,c.name]))
  const results=[...row.fileScope.current.results].sort((a,b)=>['Red','Amber','Green'].indexOf(a.status)-['Red','Amber','Green'].indexOf(b.status))
  const scopeRows=scopes.map((s,index)=>{
    const record=cases.get(s.id)
    const action=record?link('investigations',record.id,record.id+' · '+record.status):
      s.exceptions||s.changed?'<button type="button" class="btn '+(index?'':'primary')+'" data-scope="'+index+'">Open investigation</button>':'—'
    return [s.field?link('attributes',row.file+'.'+s.field,s.field):'<strong>Whole file</strong>',
      s.previous?color(s.previous.status):'No prior score',s.current.status?color(s.current.status):'Unscored',
      s.changed?esc(s.transition):s.previous&&s.current.status?'Unchanged':'—',
      '<b>'+s.exceptions+'</b> of '+s.current.results.length,s.red,s.amber,action]
  })
  element.innerHTML='<div class="incident-summary">'+scopeStatus(row.fileScope)+'<strong>'+row.exceptions+' of '+row.total+' controls in exception</strong>'+
    color('Red')+' '+row.red+color('Amber')+' '+row.amber+color('Green')+' '+row.green+
    (row.unscored?' · '+row.unscored+' unscored':'')+'<span>'+row.affected+' affected attributes · '+row.changes+' status changes</span></div>'+
    section('File and attributes',table(['Scope','Previous','Current','Change','Exceptions','Red','Amber','Investigation'],scopeRows))+
    section('Control results',table(['Attribute','Control','Link','Previous','Current','Violations','Rows checked'],results.map(r=>{
      const prev=before.get(resultKey(r))
      before.delete(resultKey(r))
      return [code(r.field==='*'?'Whole file':r.field||'Whole file'),link('controls',r.code,r.code+' · '+(controls.get(r.code)||'Unknown')),
        r.linkId?link('links',r.linkId,r.linkId):'—',value(prev),value(r),esc(r.violations??'—'),esc(r.rowCount??'—')]
    })))+
    (before.size?section('Absent from this run',table(['Attribute','Control','Previous result'],[...before.values()].map(r=>[code(r.field),code(r.code),value(r)]))):'')+
    section('Run details',facts([['Run date',esc(row.date)],['Run ID',link('runs',row.run,row.run)],['Execution',color(row.runStatus)],
      ['Job',code(row.job)],['Duration',esc(row.duration||'—')],['Owner',esc(row.owner)],
      ['Previous run',row.fileScope.previous?link('runs',row.fileScope.previous.run,row.fileScope.previous.date+' · '+row.fileScope.previous.run):'—']]))
  for(const b of element.querySelectorAll('[data-scope]'))b.onclick=()=>investigateChange({...scopes[Number(b.dataset.scope)],owner:row.owner})
  actions(element,button('Dataset history',()=>go('incidents?file='+encodeURIComponent(row.file))),
    button('All status changes',()=>go('overview?file='+encodeURIComponent(row.file))),button('Open specification',()=>go('files',row.file)))
}

function incidentRecords(){
  const rows=db.incidents.filter(qualityIncident).sort(sortPriority)
  return {title:'Tracked incidents',records:true,actions:[button('Dataset incidents',()=>go('incidents'))],subtitle:'Review ownership, related signals and decisions.',
    metrics:[{label:'Incidents',value:rows.length},...['Critical','High','Medium'].map(priority=>({label:priority,value:rows.filter(r=>r.priority===priority).length,tone:tone(priority),filter:{priority}}))],
    rows,columns:incidentColumns,filters:['priority','status','owner'],inspector:inspectIncident}
}

const color = value => tag(value,tone(value))
function comparison(change){
  const {previous,current}=change
  const key=r=>JSON.stringify([r.field,r.linkId||r.code])
  const before=new Map((previous?.results||[]).map(r=>[key(r),r]))
  const after=new Map(current.results.map(r=>[key(r),r]))
  const display=r=>r?color(r.status)+' '+(r.rate==null?'':esc(r.rate)+'%'):'No result'
  const rows=[...new Set([...before.keys(),...after.keys()])].map(k=>{
    const a=before.get(k),b=after.get(k),r=b||a
    return [code(r.field),code(r.code),code(r.linkId),display(a),display(b)]
  })
  return facts([['Previous run',previous?code(previous.run)+' · '+esc(previous.date)+' '+color(previous.status):'No prior score'],
    ['Current run',code(current.run)+' · '+esc(current.date)+' '+color(current.status)]])+
    section('Control results',table(['Attribute','Control','Link','Previous','Current'],rows))+
    (previous&&rows.some(r=>r.includes('No result'))?'<p class="note">Coverage changed. Check missing or added controls before concluding that quality changed.</p>':'')
}

function investigateChange(row){
  const existing=db.investigations.find(i=>i.changeId===row.id)
  if(existing)return go('investigations',existing.id)
  modal('Open investigation',facts([['Target',code(row.file)],['Level',esc(row.field||'File')],['Change',esc(row.transition)],['Run',code(row.current.run)]])+
    field('Owner','owner',row.owner)+select('Priority','priority',['Critical','High','Medium'],row.to==='Red'?'High':'Medium')+
    '<label>Initial note (optional)<textarea name="note" rows="3"></textarea></label>',data=>{
    const owner=data.get('owner').trim()
    if(!owner)throw Error('Enter an owner.')
    const at=now(),id=nextId('INV',db.investigations)
    const incident={id:nextId('INC',db.incidents),file:row.file,title:(row.field||'File')+' · '+row.transition,
      owner,status:'Investigating',priority:data.get('priority'),createdAt:at,runId:row.current.run,job:'check-'+row.file}
    const {current,previous,field:attribute}=row
    const evidence={currentRun:current.run,previousRun:previous?.run,change:structuredClone({current,previous,field:attribute}),
      sources:[...upstream(row.file)].filter(f=>f!==row.file)}
    db.incidents.unshift(incident)
    db.investigations.unshift({id,incidentId:incident.id,changeId:row.id,status:'Evidence captured',evidence,at})
    const note=data.get('note').trim()
    if(note)db.notes.unshift({id:nextId('NOTE',db.notes),type:'investigation',subject:id,text:note,author:'Local operator',at})
    save('Opened investigation',id,row.file+' · '+incident.title+' · '+current.run)
    go('investigations',id)
  },'Open investigation')
}

function statusChanges(){
  const {changes}=qualityHistory(db.runs)
  const investigations=new Map(db.investigations.map(i=>[i.changeId,i]))
  const owners=new Map(db.files.map(f=>[f.name,f.owner]))
  for(const row of changes){
    row.owner=owners.get(row.file)||'Unassigned'
    row.investigation=investigations.get(row.id)?.id||'—'
  }
  const count=(label,key,value,tone)=>({label,value:changes.filter(r=>r[key]===value).length,tone,filter:{[key]:value}})
  return {title:'Status changes',subtitle:'Each file and attribute takes its worst recorded control colour. Changes compare consecutive scored runs for that target.',
    actions:[button('Investigations',()=>go('investigations')),button('Run history',()=>go('runs'))],
    metrics:[{label:'All changes',value:changes.length},count('Latest run','period','Latest run','blue'),count('Worsened','direction','Worsened','red'),
      count('Green → Amber','transition','Green → Amber','amber'),count('Improved','direction','Improved','green'),count('Files','level','File'),count('Attributes','level','Attribute')],
    rows:changes,columns:[column('transition','Change',181,r=>color(r.from)+' → '+color(r.to)),nameColumn('file','File or table',249),
      column('field','Attribute',155,r=>r.field?code(r.field):'Whole file'),column('date','Batch date',116),column('period','Run',111),
      column('investigation','Investigation',124),column('owner','Owner',152),column('level','Level',105),column('direction','Direction',114)],
    filters:['level','transition','direction','period','file','field','owner','date'],
    inspector(row,element){
      element.innerHTML='<h2>'+esc(row.file)+' · '+esc(row.field||'Whole file')+'</h2><p>'+color(row.from)+' → '+color(row.to)+' · '+esc(row.owner)+'</p>'
      actions(element,button(row.investigation==='—'?'Open investigation':'View investigation '+row.investigation,()=>investigateChange(row),'primary'),
        button('Open file',()=>go('files',row.file)),...(row.field?[button('Open attribute',()=>go('attributes',row.file+'.'+row.field))]:[]),
        button('Previous run',()=>go('runs',row.previous.run)),button('Current run',()=>go('runs',row.current.run)))
      element.insertAdjacentHTML('beforeend',comparison(row))
    }}
}

function inspectLineage(row, element) {
  const file = row.file || row.output;
  const feeders = db.jobs.filter(job => job.output === file);
  const consumers = db.jobs.filter(job => job.inputs?.includes(file));
  element.innerHTML = `<h2>${esc(file)}</h2>${section('Producers', table(['Job', 'Inputs', 'Status'], feeders.map(job =>
    [esc(job.name), job.inputs.map(code).join('<br>'), tag(job.status, tone(job.status))]), 'Source dataset.'))}
    ${section('Consumers', table(['Job', 'Output', 'Status'], consumers.map(job =>
      [esc(job.name), code(job.output), tag(job.status, tone(job.status))]), 'Terminal dataset.'))}
    ${section('Upstream datasets', [...upstream(file)].slice(1).map(code).join('<br>') || '<p class="muted">No upstream dependencies.</p>')}
    ${section('Downstream datasets', downstream(file).map(code).join('<br>') || '<p class="muted">No downstream dependencies.</p>')}`;
  actions(element, ...[...feeders, ...consumers].map(job => button(job.name, () => go('jobs', 'check-'+job.output))));
}

function lineage() {
  const datasets = new Set([...db.files.map(file => file.name), ...db.jobs.flatMap(job => [...job.inputs, job.output])]);
  const rows = [...datasets].filter(Boolean).map(file => ({
    id: file, file, producer: db.jobs.find(job => job.output === file)?.name || 'Source',
    consumers: db.jobs.filter(job => job.inputs?.includes(file)).length,
    upstream: upstream(file).size - 1, impact: downstream(file).length,
  }));
  return {title: 'Lineage', subtitle: 'Trace upstream dependencies and downstream impact.',
    rows, columns: [nameColumn('file', 'Dataset', 230), column('producer', 'Producer', 155),
      column('consumers', 'Direct consumers', 145), column('upstream', 'Upstream datasets', 145),
      column('impact', 'Downstream datasets', 155)], filters: ['producer'], inspector: inspectLineage, defaultId: rows[0]?.id};
}

function jobRows(){
  return controlJobs().map(job=>{
    return {...job,status:job.status==='Retired'?'Retired':!job.approved?'No approved links':job.status}
  })
}
function jobs(){
  const rows=jobRows()
  return {title:'Control jobs',subtitle:'AWS EventBridge schedules AWS Glue jobs. Each job checks one file or table.',
    metrics:[{label:'All targets',value:rows.length},...['Ready','Success','Failed','Blocked','No approved links'].map(value=>({label:value,value:rows.filter(r=>r.status===value).length,tone:tone(value),filter:{status:value}}))],
    rows,columns:[nameColumn('name','File or table',260),column('source','Source',130),statusColumn(),column('approved','Approved',98),column('pending','Pending',95),column('owner','Owner',145),nameColumn('location','Target',225)],
    filters:['source','status','owner'],actions:[],
    inspector(row,element){
      const eligible=new Set(approvedLinks(now().slice(0,10)).filter(l=>l.file===row.name).map(l=>l.id))
      const runs=db.runs.filter(r=>r.job===row.id)
      const attrs=fileFor(row.name).attributes
      element.innerHTML=facts([['Source',esc(row.source)],['Target',code(row.location)],['Status',tag(row.status,tone(row.status))],['Owner',esc(row.owner)],['Approved',row.approved],['Pending',row.pending]])
      actions(element,button('Status changes',()=>go('overview?file='+encodeURIComponent(row.name))),button('Glue execution plan',()=>gluePlan(row.name)),button('Open specification',()=>go('files',row.name)),button('Browse attributes',()=>go('attributes?file='+encodeURIComponent(row.name))))
      if(!eligible.size)element.insertAdjacentHTML('beforeend','<p class="note">No approved controls are eligible to run on this target.</p>')
      element.insertAdjacentHTML('beforeend',section('Control assignments · '+row.assignments.length,table(['Control','Attribute','Data type','Nullability','Approval','Execution','Parameters'],row.assignments.map(l=>{
        const a=attrs.find(x=>x.name===l.field)
        return ['<a href="#/links/'+encodeURIComponent(l.id)+'">'+code(l.controlCode)+' '+esc(db.controls.find(c=>c.code===l.controlCode)?.name)+'</a>',code(l.field),esc(a?.dataType||'—'),a?(a.nullable?'NULL':'NOT NULL'):'—',tag(l.status,l.status==='Approved'?'green':'amber'),!l.active?'Inactive':!eligible.has(l.id)?'Excluded':'Included',esc(Object.entries(l.params||{}).map(([k,v])=>k+' = '+v).join(' · ')||'—')]
      }),'No controls linked. Add a control from the file specification.'))+
      section('Target runs',table(['Run','Batch date','Status','Results'],runs.map(r=>['<a href="#/runs/'+encodeURIComponent(r.id)+'">'+code(r.id)+'</a>',esc(r.date),tag(r.status,tone(r.status)),r.results.length]),'No individual runs recorded for this target.')))
    }}
}

function resultTable(results) {
  return table(['Control', 'Target', 'Pass', 'Result'], results.map(result =>
    [code(result.code), code(`${result.file}.${result.field}`), result.rate == null ? '—' : `${esc(result.rate)}%`, tag(result.status, tone(result.status)) + (result.suppression ? '<br><small>Alerts suppressed through ' + esc(result.suppression.until) + ' � ' + esc(result.suppression.reason) + '</small>' : '')]), 'No approved control results were recorded.');
}

function historyBrowser(){
 const dialog=modal('Evaluation history',
  '<div class="history-filters"><label>Search results<input name="q" type="search" placeholder="Run, control, link or target"></label>'+
  '<label>From<input name="since" type="date"></label><label>Through<input name="until" type="date"></label>'+
  select('Result','status',['All','Green','Amber','Red','Skipped'],'All')+
  select('Order by','sort',['Newest','Oldest','Lowest rate','Highest rate','File','Control'],'Newest')+
  '</div><div class="history-page"></div><div class="history-results"></div>',()=>{},'Done')
 dialog.classList.add('history-browser')
 const form=dialog.querySelector('form'),page=dialog.querySelector('.history-page'),out=dialog.querySelector('.history-results')
 let offset=0,seq=0,timer
 async function load(){
   const n=++seq,query=new URLSearchParams(new FormData(form))
   const sort=query.get('sort')
   if(query.get('status')==='All')query.delete('status')
   query.set('sort',sort.includes('rate')?'rate':sort==='File'?'file':sort==='Control'?'code':'day')
   query.set('dir',['Newest','Highest rate'].includes(sort)?'desc':'asc')
   query.set('offset',offset)
   try{
    const response=await fetch('/outcomes?'+query)
    const {rows,count}=await response.json()
    if(n!==seq)return
    const prev=button('Previous',()=>{offset-=100;load()}),next=button('Next',()=>{offset+=100;load()})
    prev.disabled=!offset;next.disabled=offset+100>=count
    page.replaceChildren((count?offset+1:0)+'–'+Math.min(offset+100,count)+' of '+count.toLocaleString()+' evaluations',prev,next)
    out.innerHTML=table(['Date','Run','Link','Control','Target','Rate','Result'],rows.map(x=>[
      esc(x.day),'<a href="#/runs/'+encodeURIComponent(x.run)+'">'+code(x.run)+'</a>',
      '<a href="#/links/'+encodeURIComponent(x.link)+'">'+code(x.link)+'</a>',code(x.code),code(x.file+'.'+x.field),
      x.rate==null?'—':esc(x.rate)+'%',tag(x.status,tone(x.status))]),'No evaluations match these filters.')
   }catch{out.replaceChildren(button('Retry loading results',load))}
 }
 form.oninput=()=>{offset=0;clearTimeout(timer);timer=setTimeout(load,180)}
 out.onclick=e=>{if(e.target.closest('a'))dialog.close()}
 load()
}
function runs() {
  const rows = db.runs.map(run => ({...run, failures: (run.results ?? []).filter(result => result.status !== 'Green').length}));
  return {title: 'Runs', subtitle: 'Review recorded AWS Glue results and lineage. AWS EventBridge manages scheduling.',
    actions: [button('Evaluation history',historyBrowser)],
    metrics: [{label: 'All runs', value: rows.length}, ...['Success', 'Failed', 'Blocked'].map(value => ({label: value,
      value: rows.filter(row => row.status === value).length, tone: tone(value), filter: {status: value}}))],
    rows, columns: [nameColumn('id', 'Run', 205), column('date', 'Batch date', 145), statusColumn(),
      column('job', 'Job', 160), column('failures', 'Exceptions', 120), column('duration', 'Duration', 120)],
    filters: ['status', 'job'], defaultId: rows[0]?.id,
    inspector(row, element) {
      const job = jobFor(row.job);
      const snapshot = row.lineage ?? db.jobs.filter(item => row.jobs?.some(stage => stage.id === item.id) || item.id === job?.id);
      element.innerHTML = `<h2>${esc(row.id)}</h2>${facts([['Batch date', esc(row.date)], ['Result', tag(row.status, tone(row.status))],
        ['Duration', esc(row.duration || '—')], ['Job', esc(row.job || 'Batch')]])}`;
      tabbed(element, {
        Results(body) {
          body.innerHTML = resultTable(row.results ?? []);
          actions(body, ...db.incidents.filter(qualityIncident).filter(item => item.runId === row.id).map(item => button(item.id, () => go('incidents', item.id))));
        },
        'Lineage & manifests'(body) {
          body.innerHTML = section(row.lineage ? 'Recorded lineage' : 'Job dependencies', table(['Job', 'Input', 'Output'],
            snapshot.map(item => [esc(item.name), (item.inputs ?? []).map(code).join('<br>'), code(item.output)])))
            + section('Manifests', table(['Dataset', 'Rows', 'Fingerprint'], (row.manifests ?? []).map(manifest => [
              code(manifest.file), esc(manifest.rows), code(manifest.fingerprint),
            ]), 'No manifest was captured for this run.'));
        },
      }, row.id);
    }};
}

function gluePlan(file){
 const dialog=modal('AWS Glue execution plan',field('Batch date','date',now().slice(0,10),'date')+'<p class="note">The plan contains only approved, active assignments for this target. AWS EventBridge manages job scheduling.</p><pre style="white-space:pre-wrap;max-height:46vh;overflow:auto" data-json></pre>',data=>{
  const plan=compile(db,file,data.get('date'))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}))
  a.download=file+'-'+plan.batchDate+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 },'Download plan')
 const date=dialog.querySelector('[name=date]')
 date.oninput=()=>{
  const out=dialog.querySelector('[data-json]')
  try{out.textContent=JSON.stringify(compile(db,file,date.value),null,2);dialog.querySelector('.primary').disabled=false}
  catch(e){out.textContent=e.message;dialog.querySelector('.primary').disabled=true}
 }
 date.oninput()
}

function approvedLinks(date) {
 return db.links.filter(link=>{
  const control=versionFor(db.controls.find(item=>item.code===link.controlCode),link.controlVersion)
  const file=versionFor(fileFor(link.file),link.fileVersion)
  return link.active && link.status==='Approved' && control?.status==='Approved' && file?.status==='Published'
   && [link,control,file].every(item=>!item.effectiveDate||item.effectiveDate<=date)
   && (link.field==='*'||file.attributes.some(a=>a.name===link.field))
 })
}

function captureEvidence(incident) {
  const result = incident.linkId ? latestResult(incident) : null;
  const resultRun = incident.runId ? runFor(incident.runId) : db.runs.find(run => run.results?.includes(result));
  const ordered = recentRuns()
  const previous = resultRun && ordered.slice(ordered.indexOf(resultRun) + 1).find(run =>
    run.results?.some(item => item.linkId === incident.linkId));
  const earlier = previous?.results.find(item => item.linkId === incident.linkId);
  return structuredClone({
    currentRun: resultRun?.id, previousRun: previous?.id, result, earlier,
    sources: [...upstream(incident.file)].filter(file => file !== incident.file),
    related: correlate(incident).map(item => item.id),
  });
}

function conclusion(evidence) {
  if(evidence.change)return 'Compare the recorded control results in Evidence. A change in status alone does not establish its cause.'
  if (evidence.result && evidence.earlier) {
    if (evidence.result.revision !== evidence.earlier.revision) return 'The control revision changed between the compared runs. Review the two rule versions before drawing conclusions.';
    if (evidence.result.rate < evidence.earlier.rate) return 'The pass rate fell compared with the previous run. The captured results show when the change occurred. The precise cause remains undetermined.';
  }
  return 'The available records do not establish a cause. Compare the target with upstream datasets and job evidence before deciding.';
}

function investigations(selectedId) {
  const rows = db.incidents.filter(i=>(qualityIncident(i)&&i.id===selectedId)||db.investigations.some(r=>r.incidentId===i.id)).sort(sortPriority).map(incident => {
    const record = db.investigations.find(item => item.incidentId === incident.id);
    return {id: record?.id || incident.id, incidentId: incident.id, title: incident.title, priority: incident.priority,
      status: record?.status || 'New', owner: incident.owner, file: incident.file};
  });
  return {title: 'Investigations', subtitle: 'Review evidence and decisions. New signals are available in Status changes.',
    actions:[button('Status changes',()=>go('overview'),'primary')],
    metrics: ['Evidence captured', 'Decision recorded', 'Closed'].map(value => ({label: value,
      value: rows.filter(row => row.status === value).length, filter: {status: value}})),
    rows, columns: [nameColumn('id', 'Investigation', 115), column('title', 'Signal', 245), statusColumn('status', 'Stage', 158),
      nameColumn('file', 'Dataset', 219), column('owner', 'Owner', 140)],
    filters: ['status', 'priority', 'owner'], defaultId: rows[0]?.id, inspector: inspectInvestigation};
}

function inspectInvestigation(row, element) {
  const incident = findIncident(row.incidentId);
  const investigation = db.investigations.find(item => item.id === row.id);
  element.innerHTML = `<h2>${esc(row.title)}</h2>${facts([['Incident', code(incident.id)], ['Target dataset', code(incident.file)],
    ['Owner', esc(incident.owner || 'Unassigned')], ['Stage', tag(row.status, tone(row.status))]])}`;
  if(qualityIncident(incident)) actions(element, button('Open incident', () => go('incidents', incident.id)),...(investigation?.evidence?.change?.current.results.some(r=>['Red','Amber'].includes(r.status))?[button('Dataset incident',()=>go('incidents',JSON.stringify([incident.runId,incident.file])))]:[]));
  if (!investigation) {
    element.insertAdjacentHTML('beforeend', '<p class="note">Capture the relevant run results and upstream dependencies to begin.</p>');
    actions(element, button('Start investigation', () => {
      const id = nextId('INV', db.investigations);
      db.investigations.unshift({id, incidentId: incident.id, status: 'Evidence captured', evidence: captureEvidence(incident), at: now()});
      if (incident.status === 'Open') incident.status = 'Investigating';
      save('Captured investigation evidence', id, incident.id);
      go('investigations', id);
    }, 'primary'));
    return;
  }
  const evidence = investigation.evidence ?? {};
  tabbed(element, {
    Summary(body) {
      body.innerHTML = section('Evidence assessment', `<p class="note">${esc(conclusion(evidence))}</p>`)
        + section('Operator decision', investigation.decision ? facts([['Decision', esc(investigation.decision.outcome)],
          ['By', esc(investigation.decision.by)], ['At', when(investigation.decision.at)], ['Reason', esc(investigation.decision.reason)]])
          : '<p class="muted">A decision is pending.</p>') + section('Notes', notesHtml(openNotes('investigation', investigation.id)));
      actions(body, addNote('investigation', investigation.id));
      if (investigation.decision || investigation.status === 'Closed') return;
      actions(body, button('Record decision', () => modal('Record investigation decision',
        select('Outcome', 'outcome', ['Confirm regression', 'Monitor', 'Dismiss'], 'Confirm regression') + text('Reason', 'reason'), data => {
          const reason = String(data.get('reason')).trim();
          if (!reason) throw Error('Enter a reason for the decision.');
          investigation.decision = {outcome: data.get('outcome'), reason, by: 'Local operator', at: now()};
          investigation.status = 'Decision recorded';
          save('Recorded investigation decision', investigation.id, investigation.decision.outcome);
        }, 'Record decision'), 'primary'));
    },
    Evidence(body) {
      const values = [[evidence.previousRun, evidence.earlier], [evidence.currentRun, evidence.result]].filter(([id]) => id);
      body.innerHTML = (evidence.change?comparison(evidence.change):section('Run comparison', table(['Run', 'Rule revision', 'Pass', 'Result'], values.map(([id, result]) => [
        code(id), esc(result?.revision ?? '—'), result?.rate == null ? '—' : `${esc(result.rate)}%`, tag(result?.status || 'Unknown', tone(result?.status)),
      ]), 'No comparable run results were available when evidence was captured.')))
        + section('Upstream datasets', (evidence.sources ?? []).map(code).join('<br>') || '<p class="muted">No upstream dependencies captured.</p>');
      actions(body, ...values.map(([id]) => button(id, () => go('runs', id))));
    },
    Recovery(body) {
      const original=evidence.change?.current
      const latest=original && qualityHistory(db.runs).latest.get(targetKey(original.file,original.field))
      const later=latest && latest.run!==original.run
      const subsequent=!original && incident.linkId && recentRuns().find(r=>r.results?.some(x=>x.linkId===incident.linkId))
      const recovered=original ? comparableGreen(latest,original) :
        subsequent && !!runFor(evidence.currentRun) && recentRuns().indexOf(subsequent)<recentRuns().indexOf(runFor(evidence.currentRun)) && subsequent.results.some(x=>x.linkId===incident.linkId&&x.status==='Green')
      body.innerHTML = '<p class="note">'+(recovered?'A subsequent recorded run is green.':later?'Latest status '+esc(latest.status)+'. Full recovery has not been verified.':'No subsequent green result verified. Check the next scheduled run.')+'</p>'
      if(latest||subsequent) actions(body,button('Latest run',()=>go('runs',latest?.run||subsequent.id)))
      if (investigation.decision && investigation.status !== 'Closed') actions(body, button('Close investigation', () => {
        if (investigation.decision.outcome === 'Confirm regression' && (original||incident.linkId) && !recovered) {
          modal('Recovery evidence required', '<p>Wait for a subsequent green run covering the affected controls before closing a confirmed regression.</p>', () => {}, 'Close');
          return;
        }
        modal('Close investigation', text('Resolution or monitoring instructions', 'reason'), data => {
          const reason = String(data.get('reason')).trim();
          if (!reason) throw Error('Enter the closure reason.');
          investigation.status = 'Closed';
          incident.status = investigation.decision.outcome === 'Monitor' ? 'Monitoring' : 'Resolved';
          db.notes.unshift({id: nextId('NOTE', db.notes), type: 'investigation', subject: investigation.id, text: reason, author: 'Local operator', at: now()});
          save('Closed investigation', investigation.id, reason);
        }, 'Close investigation');
      }));
    },
  }, investigation.id);
}

const renderers = {overview:statusChanges, incidents, jobs, runs, investigations, lineage};

export function render(route, id) {
  const config = (renderers[route] ?? renderers.overview)(id);
  const incidentRow = route === 'investigations' && config.rows.find(row => row.incidentId === id);
  if (incidentRow) config.defaultId = incidentRow.id;
  return config;
}

