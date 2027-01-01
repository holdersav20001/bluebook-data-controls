import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {DatabaseSync} from 'node:sqlite'
import {seed,profiles} from './seed.mjs'
const port=Number(process.argv[2]||4175),host='127.0.0.1:'+port
const sql=new DatabaseSync(new URL('./workspace-'+port+'.sqlite',import.meta.url))
sql.exec('CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS revisions(id INTEGER PRIMARY KEY, at TEXT, changes TEXT)')
const put=sql.prepare('INSERT OR REPLACE INTO state VALUES(?,?)')
const version=()=>sql.prepare('SELECT coalesce(max(id),0) n FROM revisions').get().n
if(!sql.prepare('SELECT 1 FROM state').get()){
 sql.exec('BEGIN')
 for(const [key,value] of Object.entries(seed()))put.run(key,JSON.stringify(value))
 sql.exec('COMMIT')
}
sql.prepare('INSERT OR IGNORE INTO state VALUES(?,?)').run('classificationRequests','[]')
sql.exec(`CREATE TABLE IF NOT EXISTS outcomes(run TEXT, day TEXT, link TEXT, code TEXT, file TEXT, field TEXT, rate REAL, status TEXT, PRIMARY KEY(run,link));
 CREATE INDEX IF NOT EXISTS history_by_date ON outcomes(day DESC,run,link);
 CREATE INDEX IF NOT EXISTS history_by_link ON outcomes(link,day DESC);
 CREATE INDEX IF NOT EXISTS history_by_status ON outcomes(status,day DESC)`)
const indexResult=sql.prepare('INSERT OR IGNORE INTO outcomes VALUES(?,?,?,?,?,?,?,?)')
function indexRuns(runs){for(const r of runs)for(const x of r.results||[])indexResult.run(r.id,r.date,x.linkId,x.code,x.file,x.field,x.rate,x.status)}
sql.exec('BEGIN')
indexRuns(JSON.parse(sql.prepare("SELECT value FROM state WHERE key='runs'").get().value))
sql.exec('COMMIT')
const allowed=new Set(sql.prepare('SELECT key FROM state').all().map(r=>r.key))
createServer(async(req,res)=>{
 const send=(code,body,type='application/json')=>res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'"}).end(body)
 try{
 if(req.headers.host!==host)return send(403)
 const path=new URL(req.url,'http://'+host).pathname
 if(path==='/profiles')return send(200,JSON.stringify(profiles))
 if(path==='/revision')return send(200,JSON.stringify(version()))
 if(path==='/outcomes'){
 const q=new URL(req.url,'http://'+host).searchParams
 const terms=[],args=[]
 for(const [key,op] of [['status','status ='],['since','day >='],['until','day <=']])if(q.get(key)){terms.push(op+' ?');args.push(q.get(key))}
 if(q.get('q')){terms.push("instr(lower(run||' '||link||' '||code||' '||file||'.'||field),lower(?))>0");args.push(q.get('q'))}
 const where=terms.length?' WHERE '+terms.join(' AND '):''
 const sort=['rate','day','file','code'].includes(q.get('sort'))?q.get('sort'):'day'
 const direction=q.get('dir')==='asc'?'ASC':'DESC'
 const offset=Math.max(0,parseInt(q.get('offset'))||0)
 const count=sql.prepare('SELECT count(*) n FROM outcomes'+where).get(...args).n
 const rows=sql.prepare('SELECT * FROM outcomes'+where+' ORDER BY '+sort+' '+direction+',run,link LIMIT 100 OFFSET ?').all(...args,offset)
 return send(200,JSON.stringify({rows,count}))
 }
 if(path==='/state'&&req.method==='GET'){
 const data=sql.prepare('SELECT * FROM state').all().map(r=>JSON.stringify(r.key)+':'+r.value)
 return send(200,'{"revision":'+version()+',"db":{'+data.join(',')+'}}')}
 if(path==='/state'&&req.method==='POST'){
 if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send(403)
 let body='';req.setEncoding('utf8')
 for await(const chunk of req){body+=chunk;if(body.length>24000000)return send(413)}
 const {revision,changes}=JSON.parse(body)
 if(revision!==version())return send(409)
 if(!changes||Object.keys(changes).some(k=>!allowed.has(k)))return send(400)
 sql.exec('BEGIN')
 try{
 const summary=[]
 for(const [k,v] of Object.entries(changes)){
 const prev=JSON.parse(sql.prepare('SELECT value FROM state WHERE key=?').get(k).value)
 if(Array.isArray(prev)&&Array.isArray(v)&&k!=='audit'){
 const index=new Map(prev.map(x=>[x.id??x,x]))
 for(const x of v){const old=index.get(x.id??x);if(JSON.stringify(old)!==JSON.stringify(x))summary.push({k,old,new:x});index.delete(x.id??x)}
 for(const old of index.values())summary.push({k,old})
 }
 if(k==='runs')indexRuns(v)
 put.run(k,JSON.stringify(v))}
 sql.prepare('INSERT INTO revisions(at,changes) VALUES(?,?)').run(new Date().toISOString(),JSON.stringify(summary))
 sql.exec('COMMIT')
 }catch(e){sql.exec('ROLLBACK');throw e}
 return send(200,JSON.stringify({revision:version()}))}
 if(path==='/favicon.ico')return send(204)
 const file=path==='/'?'index.html':path.slice(1)
 const font=/^(barlow(-condensed)?|jetbrains-mono)-[4567]00\.woff2$/.test(file)
 if(!font&&!/^(index\.html|(app|ui|data|operations|catalogue|grid|admin|rules)\.(css|js))$/.test(file))return send(404)
 const buf=await readFile(new URL((font?'../art-direction/fonts/':'./')+file,import.meta.url))
 send(200,buf,({css:'text/css',js:'text/javascript',html:'text/html',woff2:'font/woff2'})[file.split('.').pop()])
 }catch(e){console.error(e.message);send(500)}
}).listen(port,'127.0.0.1',()=>console.log('http://'+host))

