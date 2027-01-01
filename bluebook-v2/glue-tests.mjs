import assert from 'node:assert/strict'
import {seed} from './seed.mjs'
import {compile,migrate} from './rules.js'
const db=seed()
migrate(db.controls)
const release=()=>compile(db,'fact_policy_clean','2026-12-31')
const first=release()
assert.deepEqual(first.rules.map(x=>x.operator),['byte_length','unique','not_null'])
const original=db.controls[4]
original.name='A title Glue has never seen'
assert.deepEqual(release(),first)
const generic={...original,operator:'range',code:'DC-209',id:'DC-209',name:'Bounded number'}
db.controls.push(generic)
const link={...db.links[1],id:'new',controlCode:generic.code,params:{max:500},field:'premium',status:'Pending'}
db.links.push(link)
assert.deepEqual(release(),first)
link.status='Approved'
link.effectiveDate='2027-01-01'
assert.deepEqual(release(),first)
link.effectiveDate='2026-12-31'
assert.equal(release().rules.at(-1).operator,'range')
link.active=false
assert.deepEqual(release(),first)
link.active=true
generic.versions=[structuredClone(generic)]
Object.assign(generic,{version:2,status:'Pending',operator:'not_null'})
assert.equal(release().rules.at(-1).operator,'range')
link.params={min:600,max:500}
assert.throws(release,/bounds/)
link.params={min:1}
generic.versions[0].operator='unsupported'
assert.throws(release,/supported Glue operator/)
console.error('PASS: stable generic operators, approvals, effective dates, versions, validation')
process.stdout.write(process.argv.includes('--json')?JSON.stringify(first):'')
