// Public contract shared by catalogue, local execution and the release compiler.
const param=(key,label,type='number',required=true)=>({key,label,type,required})
export const operators={
 not_null:['Not null','Value is present.',[]],
 unique:['Unique','Nulls and every occurrence of a duplicate fail.',[]],
 date_between:['Date between','Inclusive ISO dates (YYYY-MM-DD).',[param('from','From date','date'),param('to','To date','date')]],
 age_between:['Age between','Inclusive numeric age bounds.',[param('min','Minimum age'),param('max','Maximum age')]],
 byte_length:['Byte length','UTF-8 bytes, using exact, min or max.',[param('mode','Mode','text'),param('value','Bytes')]],
 range:['Numeric range','Inclusive bounds. Supply at least one.',[param('min','Minimum','number',false),param('max','Maximum','number',false)]],
 allowed_values:['Allowed values','Exact, case-sensitive membership.',[param('values','Allowed values','list')]]
}
const base=['not_null','unique','date_between','age_between','byte_length','range','allowed_values','reviewed_custom']
const variants=['not_null','unique','byte_length','range','allowed_values']
export function migrate(controls){
 for(const current of controls)for(const c of [current,...(current.versions||[])]){
  const n=Number(c.code.slice(3))
  if(c.operator==null&&c.version===1&&n>=1&&n<=208)c.operator=n<=8?base[n-1]:variants[(n-9)%5]
 }
}
export function versionFor(record,version){
 if(!record||record.status==='Retired')return null
 return record.version===version?record:record.versions?.find(v=>v.version===version)
}
export function operation(control,params){
 if(control?.operator==='reviewed_custom'&&params?.ruleCode==='reviewed'&&params.configuration==='policy_number must not be null')return 'not_null'
 return control?.operator
}
export function validate(control,attribute,p){
 const op=operation(control,p)
 const spec=Object.hasOwn(operators,op)&&operators[op]
 if(!spec)throw Error('No supported Glue operator. Create a typed control version.')
 if(!attribute)throw Error('Choose an existing attribute.')
 if(['range','age_between'].includes(op)&&!['integer','double','float','long','decimal','number','numeric'].includes(attribute.dataType))throw Error('A numeric attribute is required.')
 if(['byte_length','date_between'].includes(op)&&!['string','varchar','varchar2',...(op==='date_between'?['date','timestamp']:[])].includes(attribute.dataType))throw Error('Incompatible attribute type.')
 const params=control.operator==='reviewed_custom'?{}:p
 if(!params||Object.keys(params).some(k=>!spec[2].some(x=>x.key===k)))throw Error('Parameters do not match the operator.')
 for(const {key,label,type,required} of spec[2]){
  const v=params[key]
  if(v==null&&!required)continue
  if(v==null||type==='number'&&!Number.isFinite(v)||type==='date'&&(!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))throw Error('Invalid '+label)
 }
 if(op==='byte_length'&&(!['exact','min','max'].includes(p.mode)||!Number.isSafeInteger(p.value)||p.value<0))throw Error('Use exact, min or max and a nonnegative integer.')
 if(op==='range'&&p.min==null&&p.max==null||p.min>p.max||p.from>p.to)throw Error('Check the lower and upper bounds.')
 if(op==='allowed_values'&&(!Array.isArray(p.values)||!p.values.length||p.values.some(v=>typeof v!=='string'||!v.trim())))throw Error('Enter a nonempty list of strings.')
 return {operator:op,params}
}
export function compile(db,name,date){
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||new Date(date).toISOString().slice(0,10)!==date)throw Error('Invalid batch date.')
 const file=db.files.find(f=>f.name===name)
 const published=[file,...(file?.versions||[])].filter(f=>f?.status==='Published'&&(!f.effectiveDate||f.effectiveDate<=date)).sort((a,b)=>b.version-a.version)[0]
 if(!published||file.status==='Retired')throw Error('No published file version for '+name)
 const rules=[]
 for(const l of db.links){
  if(l.file!==name||!l.active||l.status!=='Approved'||l.effectiveDate>date)continue
  const c=versionFor(db.controls.find(x=>x.code===l.controlCode),l.controlVersion)
  if(db.controls.find(x=>x.code===l.controlCode)?.status==='Retired')continue
  if(!c)throw Error(l.id+' · Missing or retired definition. Resolve the link before release.')
  if(c.status!=='Approved'||c.effectiveDate>date)continue
  try{
   const pinned=versionFor(file,l.fileVersion)
   if(pinned?.status!=='Published')throw Error('Unpublished file version.')
   if(pinned.effectiveDate>date)continue
   const a=pinned.attributes.find(a=>a.name===l.field)
   if(!a||!published.attributes.some(x=>x.name===a.name&&x.dataType===a.dataType))throw Error('Schema changed. Retie this assignment.')
   const {greenThreshold:green,amberThreshold:amber}=l
   if(!Number.isFinite(green)||!Number.isFinite(amber)||green>100||amber<0||amber>green)throw Error('Invalid thresholds.')
   rules.push({linkId:l.id,revision:l.revision,code:c.code,version:c.version,fileVersion:l.fileVersion,column:l.field,type:a.dataType,...validate(c,a,l.params),green,amber})
  }catch(e){throw Error(l.id+' · '+e.message)}
 }
 if(!rules.length)throw Error('No eligible approved assignments.')
 return {contract:'bluebook.glue.v1',batchDate:date,target:{name,version:published.version,source:published.source||'File',location:published.location||name,format:published.format},rules}
}
const rank = new Map(['Green','Amber','Red'].map((color,i)=>[color,i]))
export const qualityIncident = incident => !/^(Missing|Overdue|Late) delivery$/i.test(incident.title)
export const targetKey = (file,field) => JSON.stringify([file,field])

// Historical batches may include multiple targets. The store lists newer runs first within a date.
export function qualityHistory(runs, observe) {
  const latest = new Map(), changes = []
  const ordered = [...runs].reverse().sort((a,b)=>a.date.localeCompare(b.date))
  for(const run of ordered){
    const groups = new Map()
    for(const result of run.results || []){
      if(!result.file) continue
      for(const field of [null,...(result.field && result.field!=='*' ? [result.field] : [])]){
        const key = targetKey(result.file,field)
        if(!groups.has(key)) groups.set(key,{file:result.file,field,run:run.id,date:run.date,results:[],status:null})
        const group = groups.get(key)
        group.results.push(result)
        if(rank.has(result.status) && (!group.status || rank.get(result.status)>rank.get(group.status))) group.status=result.status
      }
    }
    for(const [key,current] of groups){
      const previous = latest.get(key)
      observe?.(current,previous,run)
      if(!current.status) continue
      latest.set(key,current)
      if(!previous || current.status===previous.status) continue
      const id = JSON.stringify([previous.run,current.run,current.file,current.field])
      changes.push({id,previous,current,file:current.file,field:current.field,level:current.field?'Attribute':'File',
        date:current.date,from:previous.status,to:current.status,transition:previous.status+' → '+current.status,
        direction:rank.get(current.status)>rank.get(previous.status)?'Worsened':'Improved'})
    }
  }
  changes.reverse()
  for(const row of changes) row.period=latest.get(targetKey(row.file,row.field))===row.current?'Latest run':'Earlier'
  return {latest,changes}
}

export function comparableGreen(current,original){
  return current && current.run!==original.run && current.status==='Green' &&
    original.results.filter(r=>rank.has(r.status)).every(r=>current.results.some(x=>x.status==='Green' && x.field===r.field && (r.linkId ? x.linkId===r.linkId : x.code===r.code)))
}

export function datasetExceptions(runs){
  const rows=new Map()
  qualityHistory(runs,(current,previous,run)=>{
    const {file,field,date,status,results}=current
    const id=JSON.stringify([run.id,file])
    const red=results.filter(r=>r.status==='Red').length
    const amber=results.filter(r=>r.status==='Amber').length
    const exceptions=red+amber
    const changed=Boolean(previous&&status&&previous.status!==status)
    const scope={current,previous,file,field,red,amber,exceptions,changed,to:status,
      id:JSON.stringify([previous?.run??null,run.id,file,field]),
      transition:previous&&status?previous.status+' → '+status:status||'Unscored'}
    if(field===null){
      if(!exceptions)return
      const green=results.filter(r=>r.status==='Green').length
      rows.set(id,{id,name:file+' · '+date,date,file,run:run.id,job:run.job,runStatus:run.status,duration:run.duration,
        status,red,amber,green,exceptions,total:results.length,unscored:results.length-green-exceptions,
        fileScope:scope,attributes:[],affected:0,changes:Number(changed),transition:scope.transition})
    }else{
      const row=rows.get(id)
      if(!row)return
      row.attributes.push(scope)
      if(exceptions)row.affected++
      if(changed)row.changes++
    }
  })
  return [...rows.values()].reverse().sort((a,b)=>b.date.localeCompare(a.date)||b.red-a.red||b.exceptions-a.exceptions||a.file.localeCompare(b.file))
}
