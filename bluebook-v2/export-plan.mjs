import {DatabaseSync} from 'node:sqlite'
import {compile,migrate} from './rules.js'
const [, ,target,date,port='4175']=process.argv
if(!target||!date||!/^\d+$/.test(port))throw Error('Usage: node export-plan.mjs TARGET YYYY-MM-DD [PORT]')
const conn=new DatabaseSync(new URL('./workspace-'+port+'.sqlite',import.meta.url),{readOnly:true})
const db=Object.fromEntries(conn.prepare("SELECT key,value FROM state WHERE key IN ('files','controls','links')").all().map(({key,value})=>[key,JSON.parse(value)]))
conn.close()
migrate(db.controls)
process.stdout.write(JSON.stringify(compile(db,target,date),null,2)+'\n')
