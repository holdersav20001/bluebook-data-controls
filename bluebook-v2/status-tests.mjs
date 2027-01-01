import assert from 'node:assert/strict'
import {datasetExceptions,qualityHistory,comparableGreen,targetKey} from './rules.js'
const result=(field,status,file='orders')=>({file,field,linkId:field,status})
const batch=(d,...results)=>({date:'2026-12-0'+d,id:'run-'+d,results})
const history=qualityHistory([
  batch(2,result('id','Amber'),result('qty','Green'),result('name','Red','customers')),
  batch(4,result('id','Red'),result('qty','Amber')),
  batch(3,result('id','Skipped')),
  batch(1,result('id','Green'),result('qty','Green'),result('name','Red','customers')),
  batch(5,result('id','Red'),result('qty','Green'))
])
assert.deepEqual(history.changes.filter(x=>x.level==='File').map(x=>x.transition),['Amber → Red','Green → Amber'])
assert.deepEqual(history.changes.filter(x=>x.period==='Latest run').map(x=>x.field),['qty'])
const original=history.latest.get(targetKey('orders',null))
assert.equal(original.status,'Red')
assert(!comparableGreen({run:'new',status:'Green',results:[result('qty','Green')]},original))
assert(comparableGreen({run:'new',status:'Green',results:[result('qty','Green'),result('id','Green')]},original))
assert.equal(qualityHistory([batch(1,result('qty','Skipped'))]).changes.length,0)
console.log('Passed file and attribute changes, mixed batches, skipped controls, ordering and recovery')

const incidents=datasetExceptions([
  {...batch(2,result('a','Red')),id:'same-day-retry'},
  batch(1,result('a','Green'),result('b','Green')),
  batch(2,result('a','Amber'),{...result('a','Red'),linkId:'second'},result('b','Green'),result('*','Amber'),result('x','Skipped'),result('z','Red','customers')),
])
assert.equal(incidents.length,3)
const orders=incidents.find(r=>r.file==='orders'&&r.run==='run-2')
assert.deepEqual([orders.total,orders.exceptions,orders.red,orders.amber,orders.green,orders.unscored],[5,3,1,2,1,1])
assert.equal(orders.affected,1)
assert.equal(orders.changes,2)
assert.equal(incidents.find(r=>r.run==='same-day-retry').changes,0)
assert.equal(orders.attributes.find(a=>a.field==='a').exceptions,2)
assert(!orders.attributes.some(a=>a.field==='*'))
assert.equal(incidents.find(r=>r.file==='customers').total,1)
assert.equal(datasetExceptions([batch(1,result('a','Amber')),batch(2,result('a','Amber'))]).length,2)
console.log('Passed dataset grouping, repeated runs, multiple controls, file-only checks and persistent exceptions')
