import {operators,validate} from './rules.js'
import { db,profiles,sourceTypes } from './data.js';
import { esc, tag, button, go, save, modal, toast } from './ui.js';

const tone = value => ({Approved:'green', Published:'green', Green:'green', Pending:'amber', Draft:'amber', Amber:'amber', Red:'red', Rejected:'red', Retired:'neutral', Inactive:'neutral'})[value] || 'neutral';
const status = value => tag(value, tone(value));
const mono = value => `<code>${esc(value)}</code>`;
const tags = values => values?.length ? values.map(value => tag(value)).join(' ') : '—';
const note = text => `<p class="note">${esc(text)}</p>`;
const facts = values => `<dl class="facts">${values.map(([key,value]) => `<dt>${esc(key)}</dt><dd>${value}</dd>`).join('')}</dl>`;
const mini = (headers, rows, fallback = 'No records available.') => rows.length
  ? `<div class="catalogue-table"><table class="mini"><thead><tr>${headers.map(header => `<th scope="col">${esc(header)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  : note(fallback);
const controlsFor = code => db.controls.find(control => control.code === code);
const fileFor = name => db.files.find(file => file.name === name);
const linksFor = (file, field) => db.links.filter(link => link.file === file && (!field || link.field === field));
const active = link => link.active && link.status === 'Approved';
const attributeId = (file, field) => `${file}.${field}`;
const date = value => value?.slice(0,10) || '—';
const params = values => Object.entries(values || {}).map(([key,value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : value}`).join(' · ') || 'None';
const classification = record => record.classification || 'Unclassified';
const classes = ['Unclassified','Public','Internal','Confidential','Restricted'];
const options = (values, current) => values.map(value => {
  const [key,label] = Array.isArray(value) ? value : [value,value];
  return `<option value="${esc(key)}"${String(key) === String(current) ? ' selected' : ''}>${esc(label)}</option>`;
}).join('');
const field = (label, html) => `<label><span>${esc(label)}</span>${html}</label>`;
const input = (name, value = '', extra = '') => `<input name="${name}" value="${esc(value)}" ${extra}>`;
const select = (name, values, current) => `<select name="${name}">${options(values,current)}</select>`;
const area = (name, value = '', extra = '') => `<textarea name="${name}" rows="4" ${extra}>${esc(value)}</textarea>`;
const form = (...fields) => `<div class="stack">${fields.join('')}</div>`;
const col = (key,label,render,value) => ({ key,label, ...(render && {render}), ...(value && {value}) });
const listCol = (key,label) => col(key,label,row => tags(row[key]),row => (row[key] || []).join(', '));
const statCol = col('status','Status',row => status(row.status));
const keyCol = (key,label) => ({...col(key,label,row => mono(row[key])),...(['File','Attribute'].includes(label) && {width:label==='File'?265:185})});
const dateCol = key => col(key,'Date',row => esc(date(row[key])));
const metric = (label,value,tone='neutral',filter) => ({label,value,tone,filter});
const snapshot = record => {
  const { versions, history, ...copy } = record;
  return structuredClone(copy);
};
const hist = subject => db.audit.filter(entry => entry.subject === subject || entry.subject?.startsWith(subject + '.'));
const history = entries => mini(['Date','Action','Actor','Details'],entries.map(entry => [
  esc(date(entry.at)), esc(entry.action), esc(entry.actor || 'Local operator'), esc(entry.details || entry.note || '—')
]),'No changes have been recorded.');
const actionBar = (element, actions = []) => {
  if (!actions.length) return;
  const bar = document.createElement('div');
  bar.className = 'catalogue-actions';
  actions.forEach(([text, run, style]) => bar.append(button(text,run,style)));
  element.prepend(bar);
};
function navButton(title, route, id) {
  return `<button type="button" class="btn catalogue-record" data-cat-route="${esc(route)}" data-cat-id="${esc(id)}">${esc(title)}</button>`;
}
function navigation(element) {
  element.querySelectorAll('[data-cat-route]').forEach(link => link.onclick = () => go(link.dataset.catRoute,link.dataset.catId));
}
function inspectTabs(element, definitions, selected, renderTab) {
  element.innerHTML = `<div class="tabs" aria-label="Record views">${definitions.map(name => `<button type="button" aria-pressed="${name===selected}" class="${name===selected?'active':''}">${esc(name)}</button>`).join('')}</div><div data-cat-panel></div>`;
  [...element.querySelectorAll('.tabs button')].forEach((item,index) => {
    item.onclick = () => inspectTabs(element,definitions,definitions[index],renderTab);
  });
  const panel = element.querySelector('[data-cat-panel]');
  renderTab(selected,panel);
  navigation(panel);
}
function nextCode(values, prefix, width = 3) {
  const sequence = Math.max(0,...values.map(value => Number(value.slice(prefix.length)) || 0)) + 1;
  return prefix + String(sequence).padStart(width,'0');
}
function tagRecords(items, subject) {
  const existing = db.tags || [];
  modal('Apply tags',form(field('Operation',select('operation',['Add','Remove'],'Add')),
    field('Tag',select('tag',existing)),
    `<p>${items.length} selected ${items.length===1?'record':'records'}</p>`),data => {
    const value = String(data.get('tag') || '');
    if (!existing.includes(value)) throw Error('Choose a tag from the register.');
    const remove = data.get('operation') === 'Remove';
    for (const item of items) item.tags = remove
      ? (item.tags || []).filter(tag => tag !== value)
      : [...new Set([...(item.tags || []),value])];
    save(remove?'Removed tag':'Applied tag',subject,`${value} · ${items.length} record(s)`);
  },'Apply');
}
function classify(items, subject) {
  modal('Request classification',form(field('Classification',select('classification',classes,classification(items[0]))),
    field('Reason',area('reason','','required'))),data => {
    const value = String(data.get('classification'));
    const reason = String(data.get('reason')).trim();
    if (!reason) throw Error('Enter a reason for this change.');
    db.classificationRequests ||= [];
    const id = nextCode(db.classificationRequests.map(item => item.id),'CLS-');
    db.classificationRequests.push({id,subject,value,reason,status:'Pending',requestedAt:new Date().toISOString(),
      targets:items.map(item => item._classificationTarget || {type:'file',file:item.name})});
    save('Requested classification',subject,`${value} · ${reason}`);
  },'Request approval');
}

function fileEditor(existing) {
  const types=['string','integer','double','decimal','numeric','number','varchar','varchar2','date','timestamp','boolean','long','float','binary']
  const fieldRow=(a={})=>'<tr>'+[
    input('attrName',a.name,'aria-label="Attribute name" required pattern="[A-Za-z_][A-Za-z0-9_]*"'),
    '<select aria-label="Data type" name="attrType">'+options(types,a.dataType)+'</select>',
    ...['length','precision','scale'].map(key=>input(key,a[key]??'','aria-label="'+key+'" type="number" min="'+(key==='scale'?0:1)+'" step="1"')),
    '<select aria-label="Nullability" name="nullable">'+options([['yes','NULL'],['no','NOT NULL']],a.nullable===false?'no':'yes')+'</select>',
    '<button type="button" data-remove aria-label="Remove attribute">×</button>'
  ].map(cell=>'<td>'+cell+'</td>').join('')+'</tr>'
  const editor=modal(existing?'Edit file specification':'New file specification',form(
    field('File name',input('name',existing?.name,'required pattern="[A-Za-z_][A-Za-z0-9_]*"' + (existing?' readonly':''))),
    field('Source type',select('source',sourceTypes,existing?.source||'File')),
    field('File path, S3 URI or schema.table',input('location',existing?.location||existing?.name,'placeholder="Defaults to the specification name"')),
    field('Kind',select('kind',['Fact','Dimension'],existing?.kind)),
    field('Format',select('format',['Avro','CSV','Parquet','JSON','Table'],existing?.format)),
    field('Owner',select('owner',db.teams,existing?.owner)),
    field('Domain',input('domain',existing?.domain,'required')),
    field('Criticality',select('criticality',['Tier 1','Tier 2','Tier 3'],existing?.criticality)),
    '<div class="schema-editor"><table class="mini"><thead><tr><th>Attribute</th><th>Data type</th><th>Length</th><th>Precision</th><th>Scale</th><th>Nullability</th><th></th></tr></thead><tbody>'+
    (existing?.attributes.length?existing.attributes:[{}]).map(fieldRow).join('')+'</tbody></table></div><button type="button" data-add-field>+ Add attribute</button>'),data => {
    const name = String(data.get('name')).trim();
    if (!existing && fileFor(name)) throw Error('A file with this name is already registered.');
    const attributes=data.getAll('attrName').map((raw,index)=>{
      const fieldName=String(raw).trim()
      const [dataType,nullable,length,precision,scale]=['attrType','nullable','length','precision','scale'].map(k=>data.getAll(k)[index])
      for(const n of [length,precision,scale])if(n && !/^\d+$/.test(n))throw Error('Use whole numbers for size on line '+(index+1))
      if(length && +length<1 || precision && +precision<1 || scale && (!precision || +scale>+precision))throw Error('Invalid length, precision or scale on line '+(index+1))
      if(length && !['string','binary','varchar','varchar2'].includes(dataType) || (precision||scale) && !['integer','double','long','float','decimal','number','numeric'].includes(dataType))throw Error('Size does not match the type on line '+(index+1))
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(fieldName) || !['string','integer','double','boolean','date','long','float','timestamp','binary','varchar','varchar2','decimal','number','numeric'].includes(dataType) || !['yes','no'].includes(nullable)) {
        throw Error(`Check line ${index+1}. Use a field name, data type and yes or no.`);
      }
      const previous = existing?.attributes.find(attribute => attribute.name === fieldName);
      const next={...previous,name:fieldName,dataType,nullable:nullable==='yes',ordinal:index+1,tags:previous?.tags||[]}
      {
        for(const [key,n] of Object.entries({length,precision,scale})){if(n)next[key]=Number(n);else delete next[key]}
      }
      return next;
    });
    if(!attributes.length)throw Error('Add at least one attribute.')
    const signature=attrs=>JSON.stringify(attrs.map(a=>[a.name,a.dataType,a.length,a.precision,a.scale,a.nullable]))
    const schemaChanged=existing && signature(existing.attributes)!==signature(attributes)
    if (new Set(attributes.map(attribute => attribute.name)).size !== attributes.length) throw Error('Attribute names must be unique.');
    const meta = Object.fromEntries(['kind','format','owner','domain','criticality'].map(key => [key,data.get(key)]));
    meta.source=data.get('source')
    if(['Oracle','PostgreSQL','Other table'].includes(meta.source))meta.format='Table'
    meta.location=String(data.get('location')).trim()||name
    if(meta.source==='Amazon S3'&&!/^s3:[/][/][^/]+[/].+/.test(meta.location))throw Error('Use an S3 location such as s3://bucket/folder/file.avro')
    if (existing) {
      if (schemaChanged) {
        existing.versions ||= [];
        existing.versions.push(snapshot(existing));
        Object.assign(existing,{attributes,version:existing.version+1,status:'Draft'});
      }
      Object.assign(existing,meta);
    } else db.files.push({id:name,name,version:1,status:'Draft',attributes,tags:[],...meta});
    save(existing ? (schemaChanged ? 'Created draft version' : 'Updated file metadata') : 'Created file',name);
    if(!existing)go('files',name)
  });
  editor.classList.add('spec-editor')
  const body=editor.querySelector('tbody')
  const source=editor.querySelector('[name=source]'),format=editor.querySelector('[name=format]')
  source.onchange=()=>{
    const table=['Oracle','PostgreSQL','Other table'].includes(source.value)
    format.disabled=table
    if(table)format.value='Table'
    else if(format.value==='Table')format.value='Avro'
  }
  source.onchange()
  editor.querySelector('[data-add-field]').onclick=()=>{body.insertAdjacentHTML('beforeend',fieldRow());body.lastElementChild.querySelector('input').focus()}
  body.onclick=e=>{if(e.target.closest('[data-remove]'))e.target.closest('tr').remove()}
}

function fileRows() {
  return db.files.map(file => {
    const covered = new Set(linksFor(file.name).filter(active).map(link => link.field));
    return {...file,source:file.source||'File',attributeCount:file.attributes.length,coverage:`${file.attributes.filter(attribute => covered.has(attribute.name)).length}/${file.attributes.length}`,
      classification:classification(file)};
  });
}
function files() {
  const rows = fileRows();
  return {
    title:'Files', subtitle:'File specifications, ownership and schema coverage.',
    actions:[button('New file',() => fileEditor(), 'primary')],
    metrics:[metric('Files',rows.length),metric('Published',rows.filter(row => row.status==='Published').length,'green',{key:'status',value:'Published'}),
      metric('Tier 1',rows.filter(row => row.criticality==='Tier 1').length,'amber',{key:'criticality',value:'Tier 1'})],
    columns:[keyCol('name','File'),col('source','Source'),col('domain','Domain'),col('owner','Owner'),col('criticality','Criticality'),
      col('attributeCount','Fields'),col('coverage','Covered'),listCol('tags','Tags'),statCol,col('kind','Kind'),col('classification','Classification')],
    filters:['source','kind','domain','owner','criticality','classification','status'],
    rows, bulk:[{label:'Apply tags',run:rows => tagRecords(rows.map(row => fileFor(row.name)),'Files')},
      {label:'Request classification',run:rows => classify(rows.map(row => fileFor(row.name)),'Files')}],
    inspector(row,element) { fileInspector(fileFor(row.name),element); }
  };
}

function fieldHealth(file,attribute){
 const rules=linksFor(file.name,attribute.name)
 const latest=rules.filter(active).map(l=>db.runs.find(r=>r.results?.some(x=>x.linkId===l.id))?.results.find(x=>x.linkId===l.id)).filter(Boolean)
 const rates=latest.filter(x=>x.rate!=null).map(x=>x.rate)
 return [
  esc(attribute.length??'—'),esc(attribute.precision??'—'),esc(attribute.scale??'—'),
  attribute.nullable?'NULL':'<b>NOT NULL</b>',
  rules.map(l=>'<a class="assignment" href="#/links/'+encodeURIComponent(l.id)+'">'+status(l.active?l.status:'Inactive')+' '+mono(l.controlCode)+' '+esc(controlsFor(l.controlCode)?.name)+'</a>').join('')||'—',
  rates.length?tag(Math.min(...rates)+'%',latest.some(x=>x.status==='Red')?'red':latest.some(x=>x.status==='Amber')?'amber':'green'):'—'
 ]
}
function schemaDiff(file){
 const prior=file.versions?.at(-1)
 if(!prior)return ''
 const names=new Set([...prior.attributes,...file.attributes].map(a=>a.name))
 const describe=a=>a?a.dataType+' '+[a.length,a.precision,a.scale].filter(n=>n!=null).join(',')+(a.nullable?' · nullable':' · required')+' · #'+a.ordinal:'—'
 return '<h3>Schema changes from v'+prior.version+'</h3>'+mini(['Attribute','Before','After'],[...names].map(name=>[esc(name),describe(prior.attributes.find(a=>a.name===name)),describe(file.attributes.find(a=>a.name===name))]).filter(x=>x[1]!==x[2]),'No schema changes.')
}
function fileInspector(file,element) {
  inspectTabs(element,['Schema','Links','Results','Profile','Lineage','History'],'Schema',(current,panel) => {
    const headings = `<h3>${esc(file.name)}</h3>`;
    if (current === 'Schema') {
      panel.innerHTML = facts([['Source',esc(file.source||'File')],['Target',esc(file.location||file.name)],['Version',mono(`v${file.version}`)],['Status',status(file.status)],
        ['Owner',esc(file.owner || '—')],['Classification',esc(classification(file))],['Tags',tags(file.tags)]]) +
        '<div class="schema-records">'+mini(['','Attribute','Data type','Length','Precision','Scale','Nullability','Data controls','Lowest pass','Tags'],file.attributes.map(attribute => [
          `<input type="checkbox" data-cat-select="${esc(attribute.name)}" aria-label="Select ${esc(attribute.name)}">`,
          `<a class="catalogue-attribute" href="#/attributes/${encodeURIComponent(attributeId(file.name,attribute.name))}">${esc(attribute.name)}</a>`,mono(attribute.dataType),
          ...fieldHealth(file,attribute),tags(attribute.tags)
        ]),'This specification has no schema fields.')+'</div>';
      const selected = () => [...panel.querySelectorAll('[data-cat-select]:checked')].map(node => file.attributes.find(attribute => attribute.name === node.dataset.catSelect));
      actionBar(panel,[['Status changes',()=>go('overview?file='+encodeURIComponent(file.name)),'primary'],['Coverage',()=>go('coverage',file.name)],['Open control job',()=>go('jobs','check-'+file.name)],['Add control',()=>linkEditor(undefined,file.name)],['Edit specification',() => fileEditor(file)],['Tag file',() => tagRecords([file],file.name)],
        ['Tag selected fields',() => {
          const records = selected();
          if (!records.length) return toast('Select one or more fields.');
          tagRecords(records,file.name);
        }],
        ['Request classification',() => {
          const records = selected();
          if (!records.length) return classify([file],file.name);
          classify(records.map(attribute => ({...attribute,_classificationTarget:{type:'attribute',file:file.name,field:attribute.name}})),file.name);
        }]]);
    } else if(current==='Profile'){
      const source=Object.entries(profiles).find(([,ms])=>ms.some(m=>m.file===file.name))
      if(!source){panel.innerHTML=note('No column statistics were captured for this file.');return}
      const manifest=source[1].find(m=>m.file===file.name)
      panel.innerHTML=note('Recorded profile · '+source[0]+' · '+manifest.rows+' rows')+
        mini(['Attribute','Nulls','Distinct','Minimum','Maximum'],Object.entries(manifest.stats||{}).map(([k,v])=>[mono(k),esc(v.nulls),esc(v.distinct),esc(v.min??'—'),esc(v.max??'—')]))
    } else if (current === 'Links') {
      panel.innerHTML = headings + mini(['Link','Control','Attribute','Status'],linksFor(file.name).map(link => [
        navButton(link.id,'links',link.id),mono(link.controlCode)+' '+esc(controlsFor(link.controlCode)?.name),mono(link.field),status(link.active ? link.status:'Inactive')
      ]),'No controls are linked to this file.');
      actionBar(panel,[['Add control link',() => linkEditor(undefined,file.name),'primary']]);
    } else if (current === 'Results') {
      panel.innerHTML = headings + mini(['Run','Link','Rate','Status'],db.runs.flatMap(run => (run.results || [])
        .filter(result => result.file === file.name).map(result => [navButton(run.id,'runs',run.id),mono(result.linkId || result.code),
          esc(result.rate == null ? '—' : `${result.rate}%`),status(result.status)])),'No evaluation results for this file.');
    } else if (current === 'Lineage') {
      panel.innerHTML = headings + mini(['Job','Inputs','Output'],db.jobs.filter(job => job.output === file.name || (job.inputs || []).includes(file.name))
        .map(job => [navButton(job.name || job.id,'jobs','check-'+job.output),(job.inputs || []).map(source => navButton(source,'files',source)).join(' '),
          navButton(job.output,'files',job.output)]),'No lineage edges for this file.');
    } else panel.innerHTML = headings + schemaDiff(file) + mini(['Version','Status','Fields'],[file,...(file.versions || []).slice().reverse()]
      .map(version => [mono(`v${version.version}`),status(version.status),esc(version.attributes?.length)])) + history(hist(file.name));
  });
}
function attributes() {
  const rows = db.files.flatMap(file => file.attributes.map(attribute => ({
    ...attribute,id:attributeId(file.name,attribute.name),file:file.name,domain:file.domain,owner:file.owner,
    nullability:attribute.nullable?'NULL':'NOT NULL',
    approved:linksFor(file.name,attribute.name).filter(active).map(l=>l.controlCode).join(' · '),
    pending:linksFor(file.name,attribute.name).filter(l=>l.active&&l.status==='Pending').map(l=>l.controlCode).join(' · '),
    inherited:file.tags || [],classification:classification(attribute),coverage:linksFor(file.name,attribute.name).filter(active).length
  })));
  const original = row => fileFor(row.file).attributes.find(attribute => attribute.name===row.name);
  const target = row => ({...original(row),_classificationTarget:{type:'attribute',file:row.file,field:row.name}});
  return {
    title:'Attributes',subtitle:'Schema fields, classification and inherited tags across the catalogue.',
    rows,columns:[{...keyCol('name','Attribute'),width:155},{...keyCol('file','File'),width:190},
      ...[['dataType','Data type',102],['length','Length',76],['precision','Precision',90],['scale','Scale',70],['nullability','Nullability',100],['approved','Approved controls',235],['pending','Pending controls',160]].map(([key,label,width])=>({key,label,width,render:r=>['approved','pending'].includes(key)&&r[key]?tag(r[key],key==='approved'?'green':'amber'):esc(r[key]===''?'—':r[key]??'—')})),
      col('classification','Classification'),
      listCol('tags','Direct tags'),listCol('inherited','Inherited tags'),col('coverage','Approved links'),col('domain','Domain'),col('owner','Owner')],
    filters:['file','dataType','nullability','classification','domain','owner'],
    bulk:[{label:'Apply tags',run:rows => tagRecords(rows.map(original),'Attributes')},
      {label:'Request classification',run:rows => classify(rows.map(target),'Attributes')}],
    inspector(row,element) {
      element.innerHTML = `<h3>${esc(row.name)}</h3>` + facts([
        ['File',navButton(row.file,'files',row.file)],['Data type',mono(row.dataType)],['Length',row.length??'—'],['Precision',row.precision??'—'],['Scale',row.scale??'—'],['Nullability',row.nullability],
        ['Classification',esc(row.classification)],['Direct tags',tags(row.tags)],['Inherited tags',tags(row.inherited)]
      ]) + mini(['Link','Control','Status'],linksFor(row.file,row.name).map(link => [
        navButton(link.id,'links',link.id),mono(link.controlCode)+' '+esc(controlsFor(link.controlCode)?.name),status(link.active ? link.status:'Inactive')
      ]),'No control links for this attribute.');
      actionBar(element,[['Status changes',()=>go('overview?file='+encodeURIComponent(row.file)+'&field='+encodeURIComponent(row.name)),'primary'],['Open control job',()=>go('jobs','check-'+row.file)],['Apply tags',() => tagRecords([original(row)],row.id)],
        ['Request classification',() => classify([target(row)],row.id)],['Add control link',() => linkEditor(undefined,row.file,row.name)]]);
      navigation(element);
    }
  };
}

function controlEditor(existing) {
  const dialog=modal(existing?'Edit control · '+existing.code:'New control definition',form(
    existing?note('Editing '+existing.name+' v'+existing.version+'. Saving creates pending v'+(existing.version+1)+'. Existing links keep their assigned version until you update and approve them.'):'',
    field('Name',input('name',existing?.name,'required')),field('Category',select('category',['Completeness','Uniqueness','Validity','Custom logic'],existing?.category)),
    field('Glue operator',select('operator',[['','Choose a rule'],...Object.entries(operators).map(([k,v])=>[k,v[0]])],existing?.operator)),
    '<p class="note" data-contract></p><div class="stack" data-labels></div>',
    field('Description',area('behavior',existing?.behavior,'required'))),data=>{
    const operator=data.get('operator')
    if(!Object.hasOwn(operators,operator))throw Error('Choose a supported operator.')
    const parameterSchema=operators[operator][2].map(spec=>({...spec,label:String(data.get('label-'+spec.key)||'').trim()}))
    if(parameterSchema.some(spec=>!spec.label))throw Error('Each parameter needs a label.')
    if(new Set(parameterSchema.map(p=>p.label.toLowerCase())).size!==parameterSchema.length)throw Error('Use distinct parameter labels.')
    const next = { operator,name:String(data.get('name')).trim(),category:data.get('category'),behavior:String(data.get('behavior')).trim(),
      parameters:parameterSchema.map(spec => spec.label).join(', ') || 'None required',parameterSchema,status:'Pending',updatedAt:new Date().toISOString() };
    if (!next.name || !next.behavior) throw Error('Enter a name and behaviour.');
    const code = existing?.code || nextCode(db.controls.map(control => control.code),'DC-');
    if (existing) {
      if(['name','category','operator','behavior'].every(k=>existing[k]===next[k])&&existing.parameterSchema?.map(p=>p.label).join(', ')===next.parameters.replace(/^None required$/,''))throw Error('Change a field before saving.')
      existing.versions ||= [];
      existing.versions.push(snapshot(existing));
      Object.assign(existing,next,{version:existing.version+1,approvedAt:null,approvedBy:null,effectiveDate:null});
    } else db.controls.push({id:code,code,version:1,versions:[],tags:[],createdAt:next.updatedAt,...next});
    save(existing?'Updated control':'Created control',code,'v'+(existing?.version||1)+' · '+operator+' · '+next.name);
  },existing?'Save changes':'Save pending version');
  const picker=dialog.querySelector('[name=operator]')
  const describe=()=>{
    const spec=operators[picker.value]
    dialog.querySelector('[data-labels]').innerHTML=spec?.[2].length?'<h3>Parameter labels</h3>'+spec[2].map(p=>{
      const old=existing?.operator===picker.value&&existing.parameterSchema?.find(x=>x.key===p.key)
      return field(p.key+' · '+p.type,input('label-'+p.key,old?.label||p.label,'required maxlength="80"'))
    }).join('')+'<small>Set the actual values on each control link.</small>':''
    dialog.querySelector('[data-contract]').textContent=spec?spec[1]+' '+(spec[2].length?'Set on each link · '+spec[2].map(x=>x.label).join(', '):'No link parameters required.'):'Choose the operation that Glue will execute. The description is for reviewers.'
  }
  picker.onchange=describe;describe()
}

// Preserve historical demo IDs for existing links, but author against the generic catalogue.
function legacyVariant(c){
 const n=Number(c.code.slice(3))
 return n>=9&&n<=208&&c.version===1
}
function controlAction(row) {
  const control = row.controlCode ? controlsFor(row.controlCode) : row
  if (control && control.status !== 'Retired') {
    return {label:'Edit control', code:control.code, run:()=>controlEditor(control)}
  }
}

function controls() {
  const showLegacy=new URLSearchParams(location.hash.split('?')[1]).has('legacy')||db.controls.some(c=>legacyVariant(c)&&location.hash.split('?')[0]==='#/controls/'+c.code)
  return {
    rowAction:controlAction, title:'Data controls',subtitle:'Reusable rule definitions and their approved versions.',
    actions:[button(showLegacy?'Generic catalogue':'Show legacy demo variants',()=>go(showLegacy?'controls':'controls?legacy=1')),button('New control',() => controlEditor(),'primary')],
    rows:db.controls.filter(c=>showLegacy||!legacyVariant(c)),columns:[keyCol('code','Code'),col('name','Definition'),col('category','Category'),
      col('operator','Glue operator'),col('version','Version',row => mono(`v${row.version}`)),col('behavior','Behaviour'),col('parameters','Parameters'),statCol],
    filters:['category','status'],
    bulk:[{label:'Apply tags',run:rows => tagRecords(rows,'Data controls')}],
    inspector(control,element) {
      inspectTabs(element,['Definition','Versions','History'],'Definition',(current,panel) => {
        panel.innerHTML = `<h3>${esc(control.name)}</h3>`;
        if (current==='Definition') {
          panel.innerHTML += facts([['Code',mono(control.code)],['Glue operator',mono(control.operator||'Unmapped')],['Execution',esc(operators[control.operator]?.[1]||'Legacy rule · reviewed mappings only')],['Category',esc(control.category)],['Version',mono(`v${control.version}`)],
            ['Status',status(control.status)],['Behaviour',esc(control.behavior)],['Parameters',esc(control.parameters)],['Tags',tags(control.tags)]]);
          const actions = [['Apply tags',() => tagRecords([control],control.code)]];
          if (control.status==='Pending') actions.push(['Review approval',() => go('approvals',`controls:${control.code}`)]);
          if (control.status!=='Retired') actions.push(['Retire',() => confirmAction('Retire control',control.code,() => {
            control.status='Retired';
            control.retiredAt=new Date().toISOString();
            save('Retired control',control.code);
          }),'danger']);
          actionBar(panel,actions);
        } else if (current==='Versions') {
          panel.innerHTML += mini(['Version','Status','Name','Operator','Parameters','Behaviour'],[control,...(control.versions || []).slice().reverse()]
            .map(version => [mono(`v${version.version}`),status(version.status),esc(version.name),mono(version.operator),esc(version.parameters),esc(version.behavior)]));
        } else panel.innerHTML += history(hist(control.code));
      });
    }
  };
}

function confirmAction(title, subject, run) {
  modal(title,form(note(subject)),run,title.split(' ')[0]);
}

function latestApproved(control){
  if(!control||control.status==='Retired')return null
  return control.status==='Approved'?control:[...(control.versions||[])].reverse().find(v=>v.status==='Approved')
}
function checkLink(record, ignoredId, checkDuplicate = true) {
  const control = latestApproved(controlsFor(record.controlCode));
  const file = fileFor(record.file);
  const attribute = file?.attributes.find(attribute => attribute.name === record.field);
  if (!control || control.status!=='Approved') throw Error('Choose an approved control definition.');
  if (!file || file.status!=='Published') throw Error('Choose a published file specification.');
  if (record.field!=='*' && !attribute) throw Error('Choose an attribute in the selected file.');
  validate(control,attribute,record.params)
  if (record.greenThreshold < record.amberThreshold) throw Error('Green threshold must be at or above amber.');
  if (record.params?.min!=null && record.params?.max!=null && record.params.min > record.params.max) throw Error('Minimum must be at or below maximum.');
  if (record.params?.from && record.params?.to && record.params.from > record.params.to) throw Error('From date must be at or before to date.');
  const canonical = values => JSON.stringify(Object.entries(values || {}).sort(([a],[b]) => a.localeCompare(b)));
  if (checkDuplicate && db.links.some(link => link.id!==ignoredId && link.active && link.controlCode===control.code && link.file===file.name && link.field===record.field &&
    canonical(link.params)===canonical(record.params))) throw Error('This exact link already exists.');
  return {control,file};
}
function revision(link, changes, action) {
  const previous = snapshot(link);
  Object.assign(link,changes,{revision:link.revision+1,updatedAt:new Date().toISOString()});
  link.history ||= [];
  link.history.unshift({revision:link.revision,action,at:link.updatedAt,actor:'Local operator',snapshot:previous});
}
function linkEditor(existing, initialFile, initialField, initialControl) {
  const approved = db.controls.map(latestApproved).filter(control => control && control.status==='Approved' && (control.code===existing?.controlCode||(!legacyVariant(control)&&Object.hasOwn(operators,control.operator))));
  const published = db.files.filter(file => file.status==='Published');
  if(existing&&!approved.some(c=>c.code===existing.controlCode))return toast('No approved version of this definition is available.')
  if (!approved.length || !published.length) return toast('An approved control and published file are required.');
  const selectedFile = existing?.file || initialFile || published[0].name;
  const selectedControl = existing?.controlCode || initialControl || approved[0].code;
  const dialog = modal(existing?'Edit control link':'New control link',form(
    field('Definition',select('controlCode',approved.map(control => [control.code,`${control.code} · ${control.name}`]),selectedControl)),
    field('File',select('file',published.map(file => file.name),selectedFile)),
    field('Attribute',select('field',[],existing?.field || initialField)),
    field('Scope',select('scope',['Every row','Whole column'],existing?.scope || 'Every row')),
    field('Green threshold (%)',input('greenThreshold',existing?.greenThreshold ?? 95,'type="number" min="0" max="100" step="0.1" required')),
    field('Amber threshold (%)',input('amberThreshold',existing?.amberThreshold ?? 90,'type="number" min="0" max="100" step="0.1" required')),
    '<div class="stack" data-cat-params></div>'),data => {
    const control = latestApproved(controlsFor(data.get('controlCode')));
    const values = {};
    for (const spec of control?.parameterSchema || []) {
      const value = String(data.get(`param-${spec.key}`) || '').trim();
      if (value) values[spec.key] = spec.type==='number' ? Number(value) : spec.type==='list' ? value.split(',').map(item => item.trim()).filter(Boolean) : value;
      if (spec.required && !(spec.key in values) && control.operator!=='range') throw Error(`Enter ${spec.label.toLowerCase()}.`);
    }
    if (control?.operator==='range' && values.min==null && values.max==null) throw Error('Enter at least one range bound.');
    const record = {controlCode:data.get('controlCode'),file:data.get('file'),field:data.get('field'),scope:data.get('scope'),
      greenThreshold:Number(data.get('greenThreshold')),amberThreshold:Number(data.get('amberThreshold')),params:values};
    if (record.field==='*') record.scope='Whole file';
    else if (record.scope==='Whole file') throw Error('Choose an attribute scope or select the whole file.');
    const checked = checkLink(record,existing?.id);
    const updates = {...record,controlVersion:checked.control.version,fileVersion:checked.file.version,status:'Pending',
      approvedAt:null,approvedBy:null};
    if (existing) {
      revision(existing,updates,'Retied');
      save('Retied link',existing.id,`${record.file}.${record.field}`);
    } else {
      const id = nextCode(db.links.map(link => link.id),'link-',4);
      const at = new Date().toISOString();
      db.links.push({...updates,id,active:true,revision:1,createdAt:at,updatedAt:at,createdBy:'Local operator',
        history:[{revision:1,action:'Created',at,actor:'Local operator'}]});
      save('Created link',id,`${record.file}.${record.field}`);
    }
  },'Save pending link');
  const paramsBox = dialog.querySelector('[data-cat-params]');
  const fileSelect = dialog.querySelector('[name="file"]');
  const controlSelect = dialog.querySelector('[name="controlCode"]');
  const targetSelect = dialog.querySelector('[name="field"]');
  const updateFields = (value = '') => {
    const current = fileFor(fileSelect.value);
    targetSelect.innerHTML = options((current?.attributes || []).map(attribute => attribute.name),value);
  };
  const updateParameters = () => {
    const control = latestApproved(controlsFor(controlSelect.value));
    paramsBox.innerHTML = (control?.parameterSchema || []).map(spec => {
      const value = control?.code===existing?.controlCode ? existing?.params?.[spec.key] : spec.defaultValue;
      const required = spec.required && control.operator!=='range' ? 'required' : '';
      const type = spec.type==='number' ? 'type="number" step="any"' : spec.type==='date' ? 'type="date"' : '';
      if(spec.key==='mode')return field(spec.label,select('param-mode',['exact','min','max'],value))
      return field(spec.label,input(`param-${spec.key}`,Array.isArray(value)?value.join(', '):value,`${required} ${type}`));
    }).join('');
  };
  updateFields(existing?.field || initialField);
  updateParameters();
  fileSelect.onchange = () => updateFields();
  controlSelect.onchange = updateParameters;
}
function linkSimulation(link) {
  const result = db.runs.flatMap(run => (run.results || []).map(result => ({...result,run:run.id}))).find(result => result.linkId===link.id);
  if (!result || result.rate==null) return modal('Threshold simulation',note('There is no recorded pass rate for this link.'),() => {},'Close');
  const dialog = modal('Threshold simulation',form(
    note(`${result.run} recorded a ${result.rate}% pass rate.`),
    field('Green threshold (%)',input('green',link.greenThreshold,'type="number" min="0" max="100" step="0.1" required')),
    field('Amber threshold (%)',input('amber',link.amberThreshold,'type="number" min="0" max="100" step="0.1" required')),
    '<p aria-live="polite" data-simulation></p>'
  ),() => {},'Close');
  const preview = () => {
    const green = Number(dialog.querySelector('[name="green"]').value);
    const amber = Number(dialog.querySelector('[name="amber"]').value);
    const text = green<amber ? 'Green threshold must be at or above amber.'
      : `Simulated result: ${result.rate>=green?'Green':result.rate>=amber?'Amber':'Red'}`;
    dialog.querySelector('[data-simulation]').textContent = text;
  };
  dialog.addEventListener('input',preview);
  preview();
}
function suppression(link) {
  modal('Suppress alerts',form(field('Until',input('until',link.suppression?.until,'type="date" required')),
    field('Reason',area('reason',link.suppression?.reason,'required'))),data => {
    const until = String(data.get('until'));
    const reason = String(data.get('reason')).trim();
    if (until<new Date().toISOString().slice(0,10) || !reason) throw Error('Enter a current or future date and a reason.');
    link.suppression={until,reason};
    save('Suppressed link alerts',link.id,`Through ${until} · ${reason}`);
  },'Suppress');
}
function links() {
  const rows = db.links.map(link => ({...link,definition:controlsFor(link.controlCode)?.name || link.controlCode,
    status:link.active ? link.status : 'Inactive',parameterSummary:params(link.params)}));
  return {
    rowAction:controlAction, title:'Control links',subtitle:'Assignments, parameters and approval state for controls linked to file attributes.',
    actions:[button('New link',() => linkEditor(),'primary')],
    metrics:[metric('Links',rows.length),metric('Approved',rows.filter(row => row.status==='Approved').length,'green',{key:'status',value:'Approved'}),
      metric('Pending',rows.filter(row => row.status==='Pending').length,'amber',{key:'status',value:'Pending'})],
    rows,columns:[keyCol('id','Link'),keyCol('controlCode','Code'),col('definition','Definition'),keyCol('file','File'),
      keyCol('field','Attribute'),col('parameterSummary','Parameters'),col('revision','Revision',row => mono(`r${row.revision}`)),statCol,col('scope','Scope')],
    filters:['status','controlCode','file','scope'],
    inspector(row,element) {
      const link = db.links.find(link => link.id===row.id);
      inspectTabs(element,['Assignment','Results','Impact','History'],'Assignment',(current,panel) => {
        panel.innerHTML = `<h3>${esc(link.id)}</h3>`;
        if (current==='Assignment') {
          panel.innerHTML += facts([['Definition',navButton(`${link.controlCode} v${link.controlVersion}`,'controls',link.controlCode)],
            ['File',navButton(`${link.file} v${link.fileVersion}`,'files',link.file)],['Attribute',mono(link.field)],
            ['Status',status(link.active?link.status:'Inactive')],['Scope',esc(link.scope)],['Parameters',esc(params(link.params))],
            ['Thresholds',esc(`Green ≥ ${link.greenThreshold}% · Amber ≥ ${link.amberThreshold}%`)],
            ['Alert suppression',esc(link.suppression ? `Through ${link.suppression.until} · ${link.suppression.reason}` : 'None')]]);
          const definition=controlsFor(link.controlCode)
          const actions = [['Edit link',() => linkEditor(link),'primary'],['Simulate thresholds',() => linkSimulation(link)]];
          if(definition&&definition.status!=='Retired'){
            if(definition.version!==link.controlVersion){
              panel.innerHTML+=note('This link uses v'+link.controlVersion+'. The latest definition is v'+definition.version+' · '+definition.status+'.')
              if(definition.status==='Pending')actions.push(['Review control approval',()=>go('approvals','controls:'+definition.code)])
            }
          }
          if (link.active && link.status==='Pending') actions.push(['Review approval',() => go('approvals',`links:${link.id}`)]);
          if (link.active) actions.push(['Suppress alerts',() => suppression(link)]);
          if (link.suppression) actions.push(['Clear suppression',() => {
            delete link.suppression;
            save('Cleared alert suppression',link.id);
          }]);
          actions.push([link.active?'Deactivate':'Restore',() => confirmAction(link.active?'Deactivate link':'Restore link',link.id,() => {
            if (!link.active) checkLink(link,link.id);
            const deactivating = link.active;
            revision(link,{active:!link.active,...(!deactivating && {status:'Pending',approvedAt:null,approvedBy:null})},deactivating?'Deactivated':'Restored');
            save(deactivating?'Deactivated link':'Restored link',link.id);
          }), link.active?'danger':'']);
          actionBar(panel,actions);
        } else if (current==='Results') {
          panel.innerHTML += mini(['Run','Date','Pass rate','Status'],db.runs.flatMap(run => (run.results || []).filter(result => result.linkId===link.id)
            .map(result => [navButton(run.id,'runs',run.id),esc(run.date),esc(`${result.rate}%`),status(result.status)])),'No evaluation results for this link.');
        } else if (current==='Impact') {
          const downstream = new Set([link.file]);
          const affected = [];
          for (let pass=0;pass<db.jobs.length;pass++) {
            for (const job of db.jobs) {
              if ((job.inputs || []).some(input => downstream.has(input)) && !affected.includes(job)) {
                affected.push(job);
                if (job.output) downstream.add(job.output);
              }
            }
          }
          panel.innerHTML += mini(['Downstream job','Output'],affected.map(job => [navButton(job.name || job.id,'jobs',job.id),
            navButton(job.output,'files',job.output)]),'This file has no recorded downstream jobs.');
        } else panel.innerHTML += mini(['Revision','Change','Date','Actor'],(link.history || []).map(entry => [
          mono(`r${entry.revision}`),esc(entry.action),esc(date(entry.at)),esc(entry.actor)
        ])) + history(hist(link.id));
      });
    }
  };
}

function tagsView() {
  const rows = db.tags.map(name => ({
    id:name,name,files:db.files.filter(file => file.tags?.includes(name)).length,
    attributes:db.files.reduce((total,file) => total + file.attributes.filter(attribute => attribute.tags?.includes(name)).length,0),
    controls:db.controls.filter(control => control.tags?.includes(name)).length
  }));
  return {title:'Tags',subtitle:'Shared catalogue labels and their direct assignments.',rows,
    actions:[button('New tag',() => modal('New tag',form(field('Tag name',input('name','','required maxlength="64"'))),data => {
      const name = String(data.get('name')).trim();
      if (!name || db.tags.some(tag => tag.toLowerCase()===name.toLowerCase())) throw Error('Enter a unique tag name.');
      db.tags.push(name);
      save('Created tag',name);
    }),'primary')],
    columns:[col('name','Tag',row => tags([row.name])),col('files','Files'),col('attributes','Attributes'),col('controls','Controls')],
    inspector(row,element) {
      element.innerHTML = `<h3>${esc(row.name)}</h3>` + facts([['Direct file assignments',row.files],['Direct attribute assignments',row.attributes],['Direct control assignments',row.controls]]) +
        mini(['Record','Kind'],[
          ...db.files.filter(file => file.tags?.includes(row.name)).map(file => [navButton(file.name,'files',file.name),'File']),
          ...db.files.flatMap(file => file.attributes.filter(attribute => attribute.tags?.includes(row.name)).map(attribute => [navButton(attributeId(file.name,attribute.name),'attributes',attributeId(file.name,attribute.name)),'Attribute'])),
          ...db.controls.filter(control => control.tags?.includes(row.name)).map(control => [navButton(control.code,'controls',control.code),'Control'])
        ],'This tag has no direct assignments.');
      navigation(element);
    }
  };
}
const coverageRules = {
  notNull:{title:'Not Null', names:['not null'], code:'DC-001'},
  unique:{title:'Unique', names:['unique'], code:'DC-002'},
  date:{title:'Business date review', names:['date between','custom rule'], code:'DC-003', manual:true},
  monetary:{title:'Monetary bound review', names:['range','custom rule'], code:'DC-006', manual:true}
};
const ruleName = control => ({not_null:'not null',unique:'unique',date_between:'date between',range:'range'})[control?.operator];
function coveragePolicy(file, attribute) {
  const names = new Set([...(file.tags || []),...(attribute.tags || [])].map(name => name.toLowerCase()));
  const rules = [];
  if (names.has('business key')) rules.push('notNull','unique');
  else if (names.has('critical data element')) rules.push('notNull');
  if (names.has('business date')) rules.push('date');
  if (names.has('monetary') || names.has('financial')) rules.push('monetary');
  return rules;
}
function coverageRows() {
  const definitions = new Map(db.controls.map(control => [control.code,control]));
  const links = new Map();
  for (const link of db.links) {
    if (link.active === false || !['Approved','Pending'].includes(link.status)) continue;
    const id = attributeId(link.file,link.field);
    if (!links.has(id)) links.set(id,[]);
    links.get(id).push(link);
  }
  return db.files.flatMap(file => file.attributes.map(attribute => {
    const id = attributeId(file.name,attribute.name);
    const assignments = links.get(id) || [];
    const checks = coveragePolicy(file,attribute).map(key => {
      const rule = coverageRules[key];
      const matching = assignments.filter(link => rule.names.includes(ruleName(definitions.get(link.controlCode))));
      const state = matching.some(link => link.status==='Approved') ? 'Covered' :
        matching.length ? 'Pending' : rule.manual ? 'Manual review' : 'Gap';
      return {key,...rule,state};
    });
    const status = !checks.length ? 'No policy' : checks.some(check => check.state==='Gap') ? 'Gap' :
      checks.some(check => check.state==='Manual review') ? 'Manual review' :
      checks.some(check => check.state==='Pending') ? 'Pending' : 'Covered';
    return {id,file:file.name,field:attribute.name,domain:file.domain,criticality:file.criticality,owner:file.owner,
      assignments,directTags:attribute.tags || [],inheritedTags:file.tags || [],
      checks,policy:checks.map(check => check.title).join(' + ') || '—',
      approved:assignments.filter(link => link.status==='Approved').length,status};
  }));
}
const coverageTone = state => ({Covered:'green',Gap:'amber',Pending:'amber','Manual review':'amber'})[state] || 'neutral';

function coveragePlan(selected) {
  const controls = new Map();
  for (const key of ['notNull','unique']) {
    const rule = coverageRules[key];
    const candidates = db.controls.filter(control => control.status==='Approved' && rule.names.includes(ruleName(control)) &&
      !(control.parameterSchema || []).length);
    controls.set(key,candidates.find(control => control.code===rule.code) || candidates[0]);
  }
  const selectedIds = new Set(selected.map(row => row.id));
  const current = coverageRows().filter(row => selectedIds.has(row.id));
  const proposals = [];
  const skipped = [];
  for (const row of current) {
    const file = fileFor(row.file);
    for (const check of row.checks) {
      const target = {file:row.file,field:row.field,rule:check.title};
      if (check.state==='Covered' || check.state==='Pending') {
        skipped.push({...target,reason:check.state==='Covered'?'Approved assignment exists':'Pending assignment exists'});
        continue;
      }
      if (check.manual) {
        skipped.push({...target,reason:'Requires parameter and business review'});
        continue;
      }
      const control = controls.get(check.key);
      if (!control || file.status!=='Published') {
        skipped.push({...target,reason:!control?'No approved parameter-free definition':'File needs publication'});
        continue;
      }
      proposals.push({...target,controlCode:control.code,controlVersion:control.version,fileVersion:file.version,
        scope:'Every row',params:{},greenThreshold:95,amberThreshold:90});
    }
  }
  return {proposals,skipped};
}

function previewCoverage(selected) {
  const initial = coveragePlan(selected);
  const rows = [
    ...initial.proposals.map(item => [mono(item.file),mono(item.field),esc(item.rule),status('Pending')]),
    ...initial.skipped.map(item => [mono(item.file),mono(item.field),esc(item.rule),esc(item.reason)])
  ];
  const summary = `${initial.proposals.length} pending links to create · ${initial.skipped.length} checks skipped`;
  modal('Preview policy assignments',form(
    note(summary),note('Proposed links require approval before evaluation. Date and monetary checks need manual review of parameters.'),
    mini(['File','Attribute','Policy check','Change'],rows,'The selected attributes have no applicable tag policies.')
  ),() => {
    if (!initial.proposals.length) return;
    const current = coveragePlan(selected).proposals;
    if (JSON.stringify(current)!==JSON.stringify(initial.proposals)) throw Error('Coverage changed. Reopen the preview to see the current assignments.');
    const batch = current.map(({rule,...record}) => {
      checkLink(record,undefined,false);
      return record;
    });
    const at = new Date().toISOString();
    const last = Number(nextCode(db.links.map(link => link.id),'link-',4).slice(5))-1;
    db.links.push(...batch.map((record,index) => ({
      ...record,id:`link-${String(last+index+1).padStart(4,'0')}`,status:'Pending',active:true,revision:1,
      createdAt:at,updatedAt:at,createdBy:'Local operator',history:[{revision:1,action:'Created from coverage policy',at,actor:'Local operator'}]
    })));
    save('Created policy links','Coverage',`${batch.length} pending links · ${selected.length} selected attributes`);
  },initial.proposals.length?'Create pending links':'Close');
}

function coverage(){
  const grouped=new Map(db.files.map(f=>[f.name,[]]))
  for(const row of coverageRows()) grouped.get(row.file).push(row)
  const rows=db.files.map(file=>{
    const attributes=grouped.get(file.name)
    const checks=attributes.flatMap(a=>a.checks)
    const count=state=>checks.filter(c=>c.state===state).length
    const covered=count('Covered'),required=checks.length
    const noPolicy=attributes.filter(a=>!a.checks.length).length
    const states=new Set(checks.map(c=>c.state))
    if(noPolicy||!required)states.add('No policy')
    return {id:file.name,name:file.name,file:file.name,attributes,fields:attributes.length,required,covered,
      percent:required?Math.floor(1000*covered/required)/10:-1,gaps:count('Gap'),pending:count('Pending'),
      manual:count('Manual review'),noPolicy,owner:file.owner,domain:file.domain,criticality:file.criticality,
      status:[...states],policy:[...new Set(checks.map(c=>c.title))],inheritedTags:file.tags||[],
      directTags:[...new Set(attributes.flatMap(a=>a.directTags))]}
  }).sort((a,b)=>b.gaps-a.gaps||b.manual-a.manual||b.pending-a.pending||a.file.localeCompare(b.file))
  const stateMetric=(label,value,tone)=>metric(label,rows.filter(r=>r.status.includes(value)).length,tone,{key:'status',value})
  const number=(key,label,width,tone)=>({...col(key,label,r=>tone&&r[key]?tag(r[key],tone):String(r[key])),width})
  return {
    title:'Coverage',subtitle:'One row per file or table. Coverage counts required tag checks with approved links. Attributes without a policy are listed separately.',
    metrics:[metric('All files',rows.length),stateMetric('Files with gaps','Gap','red'),stateMetric('With pending checks','Pending','amber'),
      stateMetric('Need manual review','Manual review','amber'),stateMetric('Files with fields outside policy','No policy','neutral')],
    rows,columns:[keyCol('file','File'),number('fields','Attributes',110),
      {...col('percent','Coverage',r=>r.required?'<span class="meter"><i style="width:'+r.percent+'%"></i></span>'+r.percent+'%':'No policy',r=>r.required?r.percent:null),width:125},
      number('required','Required',108),number('covered','Covered',104,'green'),number('gaps','Gaps',84,'red'),
      number('pending','Pending',99,'amber'),number('manual','Manual review',136,'amber'),number('noPolicy','No policy',111),
      col('owner','Owner'),col('domain','Domain'),col('criticality','Criticality'),listCol('status','Check states'),
      listCol('policy','Policies'),listCol('inheritedTags','File tags'),listCol('directTags','Attribute tags')],
    filters:['status','owner','domain','criticality','policy','inheritedTags','directTags'],
    bulk:[{label:'Preview policy links',run:selected=>previewCoverage(selected.flatMap(r=>r.attributes))}],
    inspector:inspectCoverage
  }
}

function inspectCoverage(row,element){
  const file=fileFor(row.file)
  const definitions=new Map(db.controls.map(c=>[c.code,c]))
  const states=['Gap','Manual review','Pending','Covered','No policy']
  const attributes=[...row.attributes].sort((a,b)=>states.indexOf(a.status)-states.indexOf(b.status))
  const stateBadge=s=>tag(s,s==='Gap'?'red':coverageTone(s))
  const schema=new Map(file.attributes.map(a=>[a.name,a]))
  const selected=new Set()
  const summary=row.required?row.covered+' of '+row.required+' required checks covered ('+row.percent+'%)':'No policy checks required'
  element.innerHTML='<div class="coverage-summary"><strong>'+esc(summary)+'</strong>'+tag(row.gaps+' gaps',row.gaps?'red':'neutral')+tag(row.pending+' pending',row.pending?'amber':'neutral')+
    tag(row.manual+' manual review',row.manual?'amber':'neutral')+tag(row.noPolicy+' attributes without policy')+'</div>'+
    facts([['Owner',esc(row.owner)],['Specification',status(file.status)+' v'+esc(file.version)],['Inherited tags',tags(row.inheritedTags)]])+
    '<div class="coverage-tools"><h3>Attributes and controls</h3><input type="search" placeholder="Find attribute, control or tag" aria-label="Search coverage">'+
    '<select aria-label="Check state">'+options([['','All states'],...states],'')+'</select><span aria-live="polite"></span></div><div class="coverage-fields"></div>'
  const tools=element.querySelector('.coverage-tools'),out=element.querySelector('.coverage-fields')
  const search=tools.querySelector('input'),filter=tools.querySelector('select')
  const preview=button('Preview policy links',()=>previewCoverage(selected.size?[...selected]:visible),'primary')
  tools.append(preview)
  let visible=[]
  function update(){
    tools.querySelector('span').textContent=visible.length+' of '+attributes.length+' attributes'
    preview.textContent=selected.size?'Preview selected ('+selected.size+')':'Preview policy links'
    preview.disabled=!selected.size&&!visible.length
  }
  function render(){
    const q=search.value.trim().toLowerCase()
    visible=attributes.filter(a=>(!filter.value||(a.checks.length?a.checks.some(c=>c.state===filter.value):filter.value==='No policy'))&&
      [a.field,a.policy,...a.directTags,...a.inheritedTags,...a.assignments.flatMap(l=>[l.controlCode,definitions.get(l.controlCode)?.name])].join(' ').toLowerCase().includes(q))
    out.innerHTML=mini(['Select','Attribute','Data type','Policy checks','Approved and pending controls','Direct tags','Actions'],visible.map((a,i)=>{
      const attr=schema.get(a.field)
      const checks=a.checks.map(c=>'<div>'+esc(c.title)+' '+stateBadge(c.state)+'</div>').join('')||stateBadge('No policy')
      const links=a.assignments.map(l=>'<div>'+navButton(l.controlCode,'links',l.id)+' '+esc(definitions.get(l.controlCode)?.name)+' '+status(l.status)+'</div>').join('')||'—'
      const action=(key,title)=>'<button type="button" class="btn" data-check="'+key+'" data-index="'+i+'">'+title+'</button>'
      return ['<input type="checkbox" aria-label="Select '+esc(a.field)+'" data-select="'+i+'" '+(selected.has(a)?'checked':'')+'>',
        navButton(a.field,'attributes',a.id),mono(attr.dataType)+'<br>'+esc(attr.nullable?'NULL':'NOT NULL'),checks,links,tags(a.directTags),
        (a.checks.some(c=>c.state==='Gap')?action('preview','Preview gaps'):'')+
        a.checks.filter(c=>c.state==='Manual review').map(c=>action(c.key,c.key==='date'?'Configure date':'Configure bounds')).join('')+action('add','Add control')]
    }),'No attributes match this view.')
    navigation(out)
    for(const box of out.querySelectorAll('[data-select]'))box.onchange=()=>{
      const a=visible[box.dataset.select]
      if(box.checked)selected.add(a);else selected.delete(a)
      update()
    }
    for(const b of out.querySelectorAll('[data-check]'))b.onclick=()=>{
      const a=visible[b.dataset.index],key=b.dataset.check
      if(key==='preview')return previewCoverage([a])
      if(key==='add')return linkEditor(undefined,a.file,a.field)
      const rule=coverageRules[key]
      const eligible=db.controls.map(latestApproved).filter(c=>c?.status==='Approved'&&!legacyVariant(c)&&rule.names.includes(ruleName(c)))
      const reviewed=eligible.find(c=>c.code===rule.code)||eligible[0]
      if(!reviewed)return toast('An approved definition is required for this policy check.')
      linkEditor(undefined,a.file,a.field,reviewed.code)
    }
    update()
  }
  search.oninput=filter.onchange=()=>{selected.clear();render()}
  actionBar(element,[['Open specification',()=>go('files',row.file)],['Control links',()=>go('links?file='+encodeURIComponent(row.file))],
    ['Incidents',()=>go('incidents?file='+encodeURIComponent(row.file))]])
  render()
}
function approvals() {
  const rows = [
    ...db.controls.filter(item => item.status==='Pending').map(item => ({id:`controls:${item.code}`,subject:item.code,type:'Control definition',name:item.name,kind:'controls',item,status:item.status})),
    ...db.links.filter(item => item.status==='Pending' && item.active).map(item => ({id:`links:${item.id}`,subject:item.id,type:'Control link',name:attributeId(item.file,item.field),kind:'links',item,status:item.status})),
    ...db.files.filter(item => item.status==='Draft').map(item => ({id:`files:${item.name}`,subject:item.name,type:'File specification',name:item.name,kind:'files',item,status:'Pending'})),
    ...(db.classificationRequests || []).map(item => ({id:item.id,subject:item.subject,type:'Classification',name:item.value,kind:'classification',item,status:item.status}))
  ];
  const decide = (row, approved) => modal(approved?'Approve change':'Reject change',form(
    field('Effective date',input('effective',new Date().toISOString().slice(0,10),'type="date" required')),
    field('Decision note',area('note','',approved?'':'required'))),data => {
    const effectiveDate=String(data.get('effective'));
    const decisionNote=String(data.get('note')).trim();
    if (!approved && !decisionNote) throw Error('Enter a reason for rejection.');
    const item = row.item;
    if (approved && effectiveDate>new Date().toISOString().slice(0,10)) throw Error('Choose today or an earlier effective date.');
    if (approved) {
      if (row.kind==='classification') {
        const records = item.targets.map(target => {
          const file = fileFor(target.file);
          return target.type==='attribute' ? file?.attributes.find(attribute => attribute.name===target.field) : file;
        });
        if (records.some(record => !record)) throw Error('A target is no longer available.');
        records.forEach(record => record.classification=item.value);
        item.status='Approved';
      } else if (row.kind==='links') {
        const {control,file} = checkLink(item,item.id);
        if (control.version!==item.controlVersion || file.version!==item.fileVersion) throw Error('Retie this link to the current published versions before approving.');
        revision(item,{status:'Approved',approvedAt:new Date().toISOString(),approvedBy:'Local operator',effectiveDate},'Approved');
      } else {
        if(row.kind==='controls'&&!Object.hasOwn(operators,item.operator))throw Error('Create a version with a supported Glue operator before approval.')
        Object.assign(item,{status:row.kind==='files'?'Published':'Approved',effectiveDate,approvedAt:new Date().toISOString()});
      }
    } else if (row.kind==='links') revision(item,{status:'Rejected'},'Rejected');
    else item.status='Rejected';
    save(approved?'Approved':'Rejected',row.subject,[row.type,approved && effectiveDate,decisionNote].filter(Boolean).join(' · '));
  },approved?'Approve':'Reject');
  return {
    title:'Approvals',subtitle:'Review control, link, file specification and classification changes.',
    rows,columns:[col('type','Type'),keyCol('subject','Record'),col('name','Change'),statCol],filters:['type','status'],
    metrics:[metric('Pending',rows.filter(row => row.status==='Pending').length,'amber',{key:'status',value:'Pending'})],
    inspector(row,element) {
      element.innerHTML = `<h3>${esc(row.subject)}</h3>` + facts([
        ['Change',esc(row.name)],['Type',esc(row.type)],['Status',status(row.status)],
        ['Details',esc(row.item.reason || row.item.behavior || (row.kind==='links'?params(row.item.params):`v${row.item.version}`))]
      ]) + history(hist(row.subject));
      if (row.status==='Pending') actionBar(element,[['Approve',() => decide(row,true),'primary'],['Reject',() => decide(row,false),'danger']]);
    }
  };
}
function changes() {
  const requests = approvals().rows.map(review => ({
    ...review,action:review.type,actor:'Local operator',at:review.item.requestedAt || review.item.updatedAt || review.item.createdAt,
    details:review.name,reviewId:review.id
  }));
  const audit = db.audit.filter(entry => /version|link|classification|submitted|approved|rejected|retired|suppression/i.test(entry.action))
    .map((entry,index) => ({...entry,id:`recorded:${entry.at}-${index}`,status:'Recorded'}));
  const rows = [...requests,...audit];
  return {
    title:'Change requests',subtitle:'Track submitted catalogue changes and review decisions.',
    rows,columns:[keyCol('subject','Record'),col('action','Change'),col('details','Details'),statCol,dateCol('at'),col('actor','Actor')],
    filters:['action','status','actor'],
    inspector(row,element) {
      element.innerHTML = `<h3>${esc(row.subject)}</h3>` + facts([
        ['Change',esc(row.action)],['Status',status(row.status)],['Details',esc(row.details || '—')],
        ['Date',esc(date(row.at))],['Actor',esc(row.actor || 'Local operator')]
      ]) + history(hist(row.subject));
      if (row.reviewId && row.status==='Pending') actionBar(element,[['Review approval',() => go('approvals',row.reviewId),'primary']]);
    }
  };
}
const views = {files,attributes,controls,links,tags:tagsView,coverage,approvals,changes};
export function render(route) {
  return views[route]?.();
}







