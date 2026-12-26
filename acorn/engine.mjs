// Only the forecast series and narrow status fields cross this boundary.
export const engineTemplate="{% set e='sensor.acorn_engine_status' %}{% set c='sensor.acorn_control_status' %}{% set f=state_attr(e,'forecast24') or {} %}{% set rooms=f.get('rooms',{}) %}{% set water=f.get('water',{}) %}{% set care=states('input_text.acorn_care_live_control')|from_json({}) %}{\"issued\":{{f.get('issuedAt')|to_json}},\"step\":{{f.get('stepMinutes')|to_json}},\"sync\":{{state_attr(e,'sync')|to_json}},\"gateway\":{{states(c)|to_json}},\"reason\":{{state_attr(c,'reason')|to_json}},\"care\":{{dict(at=care.get('at'),heat=care.get('heat'),fallback=care.get('roommind'))|to_json}},\"rooms\":[{% for id,r in rooms.items() %}{{dict(id=id,t=r.get('temperature'),goal=r.get('target'))|to_json}}{% if not loop.last %},{% endif %}{% endfor %}],\"water\":{{dict(t=water.get('temperature'),goal=water.get('target'))|to_json}}}"
const normal=s=>s.trim().toLowerCase().replace(/[\s-]+/g,'_')
export function forecasts(raw,profile,now=Date.now()){
 const empty={state:'offline',ids:[],series:[]}
 if(!raw||!Array.isArray(raw.rooms)||!Number.isFinite(raw.issued)||!Number.isInteger(raw.step)||raw.step<1||raw.step>60)return empty
 const keys=raw.rooms.map(r=>r.id)
 if(keys.length>100||keys.some(k=>typeof k!=='string'||!/^[-a-zA-Z0-9_]{1,64}$/.test(k))||new Set(keys).size!==keys.length)return empty
 const age=now-raw.issued
 const care=raw.care
 const current=care&&Number.isFinite(care.at)&&now-care.at*1000>=-120000&&now-care.at*1000<=900000&&[care.heat,care.fallback].every(x=>Number.isInteger(x)&&x>=0)
 const result={
  state:age>900000||age< -120000?'stale':raw.sync!==true?'unsynchronised':'current',
  issued:raw.issued,ids:keys,series:[],
  gateway:typeof raw.gateway==='string'?raw.gateway.slice(0,45):'unknown',
  reason:typeof raw.reason==='string'?raw.reason.slice(0,70):'',
  care:current?{heat:care.heat,fallback:care.fallback,at:care.at*1000}:null
 }
 if(!profile||result.state!=='current')return result
 const seen=new Map()
 for(const item of profile.items){
  const water=item.role==='Cylinder'
  for(const label of water?['Hot water']:item.room.split(',').map(s=>s.trim())){
   const k=water?'water:':'room:'+normal(label)
   if(seen.has(k))continue
   seen.set(k,true)
   const id=water?null:(profile.links?.find(a=>a.label===normal(label))?.id||normal(label))
   const line=water?raw.water:raw.rooms.find(r=>r.id===id)
   const points=[]
   if(Array.isArray(line?.t))for(const minutes of [60,180,360]){
    const i=minutes/raw.step,t=line.t[i],goal=line.goal?.[i]
    if(Number.isInteger(i))
     points.push({at:raw.issued+minutes*60000,t:Number.isFinite(t)&&t>=-50&&t<=120?t:null,goal:Number.isFinite(goal)?goal:null})
   }
   result.series.push({label,id,water,points})
  }
 }
 return result
}
export function bindings(items,links=[]){
 const labels=new Set(items.filter(x=>x.role!=='Cylinder').flatMap(x=>x.room.split(',').map(normal)))
 if(!Array.isArray(links)||links.length>labels.size)throw Error('Invalid mapping')
 const used=new Set(),names=new Set()
 const checked=links.map(({label,id})=>{
   if(!labels.has(label)||names.has(label)||typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,64}$/.test(id))throw Error('Invalid room')
   names.add(label)
   return {label,id}
 })
 for(const label of labels){
   const id=checked.find(x=>x.label===label)?.id||label
   if(used.has(id))throw Error('Duplicate engine mapping')
   used.add(id)
 }
 return checked
}
