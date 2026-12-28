import {inventoryTemplate,match,loadWeeks} from './programmes.mjs'
import {adapter,evidence} from './commission.mjs'
import http from 'node:http'
import {engineTemplate,forecasts,bindings} from './engine.mjs'
import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const finite=Number.isFinite
export function scan(states,unit='°C',now=Date.now()){
 return states.filter(x=>/^(climate|water_heater)\.[a-z0-9_]+$/.test(x.entity_id)).map(x=>{
  const id=x.entity_id,a=x.attributes||{},m=Array.isArray(a.hvac_modes)?a.hvac_modes:[],water=id.startsWith('water_heater.')
  const reported=x.last_reported||null,age=(now-Date.parse(reported))/60000
  const quality=!finite(age)?'Unknown report time':age < -2?'Check clock':age>30?'Report over 30 min old':'Recent'
  const roles=water?['Cylinder']:[...(m.includes('heat')?['Heating']:[]),...(m.includes('cool')?['Cooling']:[])]
  let reason=''
  if(/roommind|cylindermind|optimizer|optimiser|predbat|battery|inverter|_circuit_|read.only/i.test([id,x.integration,a.friendly_name].join(' ')))reason='Controller or circuit • check the underlying device'
  else if(!x.state||['unavailable','unknown'].includes(x.state))reason='Reconnect in Home Assistant'
  else if(unit!=='°C')reason='This pilot requires Celsius'
  else if(!finite(a.current_temperature))reason='No measured temperature'
  else if(!roles.length)reason='No separate heat or cool mode'
  else if(!(a.supported_features&1)||!finite(a.temperature))reason='No single temperature target'
  const area=typeof x.area==='string'?x.area.trim():''
  const brand=x.brand||x.integration||'Unidentified'
  const name=water?'Hot water':area||a.friendly_name||id.split('.')[1].replaceAll('_',' ')
  const suggest=water?'Cylinder':x.integration==='wundasmart'?'Heating':x.integration==='melcloud_home'?'Cooling':roles.length===1?roles[0]:null
  return {id,name,area,brand,roles,reason,quality,now:finite(a.current_temperature)?a.current_temperature:null,target:finite(a.temperature)?a.temperature:null,reported,
   suggest:!reason&&quality==='Recent'&&(area||water)&&roles.includes(suggest)?suggest:null}
 })
}
export function check(p,devices){
 const used=new Set(),rooms=new Set()
 if(!Array.isArray(p.items)||!p.items.length||!['Fixed','Off-peak','Dynamic'].includes(p.tariff))throw Error()
 const valid=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)
 if(!valid(p.ready)||!valid(p.start)||!valid(p.end)||(p.tariff==='Off-peak'&&p.start===p.end))throw Error()
 const items=p.items.map(({id,role,room,emitter})=>{
  const d=devices.find(x=>x.id===id)
  if(!d||d.reason||used.has(id)||!d.roles.includes(role)||typeof room!=='string'||room.length>100)throw Error()
  used.add(id)
  const labels=room.split(',').map(s=>s.trim())
  if(labels.length>1&&role!=='Cooling')throw Error()
  if(role==='Heating'&&!['UFH','Radiator','Air','Other'].includes(emitter))throw Error()
  for(const l of labels){
   const key=role==='Cylinder'?role:role+' '+l.toLowerCase()
   if(!l||rooms.has(key))throw Error()
   rooms.add(key)
  }
  return {id,role,room:labels.join(', '),emitter:role==='Heating'?emitter:null}
 })
 return {version:1,provider:'home_assistant',mode:'observe',battery:'external',items,links:bindings(items,p.links),tariff:p.tariff,start:p.start,end:p.end,ready:p.ready}
}
const template="[{% for s in states.climate|list + states.water_heater|list %}{{ dict(entity_id=s.entity_id,state=s.state,area=area_name(s.entity_id),brand=device_attr(s.entity_id,'manufacturer'),integration=config_entry_attr(config_entry_id(s.entity_id),'domain'),last_reported=s.last_reported.isoformat(),attributes=dict(friendly_name=s.attributes.get('friendly_name'),current_temperature=s.attributes.get('current_temperature'),temperature=s.attributes.get('temperature'),hvac_modes=s.attributes.get('hvac_modes'),supported_features=s.attributes.get('supported_features')))|to_json }}{% if not loop.last %},{% endif %}{% endfor %}]"
async function read(path,templateBody=template){
 const query=path==='template'
 const r=await fetch('http://supervisor/core/api/'+path,{method:query?'POST':'GET',body:query?JSON.stringify({template:templateBody}):undefined,headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.SUPERVISOR_TOKEN},signal:AbortSignal.timeout(10000),redirect:'error'})
 if(!r.ok)throw Error()
 return r.json()
}
async function discover(){
 const [states,config]=await Promise.all([read('template'),read('config')])
 return scan(typeof states==='string'?JSON.parse(states):states,config.unit_system?.temperature??'unknown')
}
async function engineRead(){
 const raw=await read('template',engineTemplate)
 return typeof raw==='string'?JSON.parse(raw):raw
}
export function app(folder,source=discover,peer='172.30.32.2',engine=source===discover?engineRead:async()=>null){
 const path=folder+'/setup.json',csrf=randomUUID()
 let data=fs.existsSync(path)?JSON.parse(fs.readFileSync(path,'utf8')):{profile:null,history:[],version:0}
 function persist(next){
  fs.writeFileSync(path+'.tmp',JSON.stringify(next),{mode:0o600})
  fs.renameSync(path+'.tmp',path)
  data=next
 }
 async function sample(){
  if(!data.profile)return
  const version=data.version
  let devices=[]
  try{devices=await source()}catch{}
  if(version!==data.version)return
  const values=data.profile.items.map(i=>{
   const d=devices.find(x=>x.id===i.id)
   return adapter(d,i.role)?.measured??null
  })
  const at=Date.now()
  persist({...data,history:[...data.history.filter(h=>h.at>at-604800000),{at,values,targets:data.profile.items.map(i=>adapter(devices.find(d=>d.id===i.id),i.role)?.target??null)}].slice(-2016)})
 }
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'")
  function reply(code,obj){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))}
  if(req.socket.remoteAddress!==peer)return reply(403,{})
  if(req.url==='/'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
   return res.end(fs.readFileSync(new URL('index.html',import.meta.url)))
  }
  if(req.url==='/programmes'&&req.method==='POST'){
   if(req.headers['x-acorn']!==csrf||req.headers['content-type']!=='application/json')return reply(403,{})
   if(!data.profile)return reply(409,{})
   try{
    let body='';req.setEncoding('utf8')
    for await(const chunk of req){body+=chunk;if(body.length>32768)return reply(413,{})}
    const {version,choices={}}=JSON.parse(body)
    if(version!==data.version)return reply(409,{})
    const raw=await read('template',inventoryTemplate)
    const inv=typeof raw==='string'?JSON.parse(raw):raw
    const weeks=await loadWeeks(inv)
    if(version!==data.version)return reply(409,{})
    if(Object.values(choices).some(id=>!inv.ids.includes(id)))return reply(400,{})
    const rows=match(data.profile.items,inv,weeks,choices)
    return reply(200,{at:Date.now(),ids:inv.ids,rows,control:false})
   }catch{return reply(503,{})}
  }
  if(req.url!=='/setup')return reply(404,{})
  if(req.method==='POST'){
   if(req.headers['x-acorn']!==csrf||req.headers['content-type']!=='application/json')return reply(403,{})
   try{
    let raw=''
    req.setEncoding('utf8')
    for await(const chunk of req){raw+=chunk;if(raw.length>65536)throw Error()}
    const p=JSON.parse(raw)
    const profile=p.reset===true?null:check(p,await source())
    if(p.version!==data.version)return reply(409,{})
    persist({profile,version:data.version+1,history:profile&&JSON.stringify(profile.items)===JSON.stringify(data.profile?.items)?data.history:[]})
    return reply(200,{ok:true})
   }catch{return reply(400,{})}
  }
  if(req.method!=='GET')return reply(405,{})
  try{
   const [devices,raw]=await Promise.all([source(),Promise.resolve().then(engine).catch(()=>null)])
   let model=forecasts(null)
   try{model=forecasts(raw,data.profile)}catch{}
   return reply(200,{...data,history:data.history.filter(h=>h.at>Date.now()-604800000),csrf,devices,model,commission:data.profile?evidence(data.profile.items,devices,data.history):null})
  }catch{return reply(503,{})}
 })
 return {server,sample}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(!process.env.SUPERVISOR_TOKEN)throw Error('Home Assistant API access required')
 const {server,sample}=app('/data')
 server.listen(8099,'0.0.0.0')
 setInterval(()=>sample().catch(()=>console.error('Could not save reading')),300000)
}
