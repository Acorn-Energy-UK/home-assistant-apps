export const days='monday tuesday wednesday thursday friday saturday sunday'.split(' ')
export const inventoryTemplate=`{% set ns=namespace(water={},rooms={}) %}
{% for e in states.climate %}
{% set ns.rooms=dict(ns.rooms,**{e.entity_id: area_id(e.entity_id)}) %}
{% endfor %}
{% for e in states.water_heater %}
{% set p=e.attributes.get('time_program_dhw') %}
{% if p is not none %}
{% set x=namespace(days={}) %}
{% for day in ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'] %}
{% if p[day] is defined %}
{% set a=namespace(periods=[]) %}
{% for z in p[day] %}{% set a.periods=a.periods+[[z.start_time|default(none),z.end_time|default(none)]] %}{% endfor %}
{% set x.days=dict(x.days,**{day:a.periods}) %}
{% endif %}
{% endfor %}
{% set ns.water=dict(ns.water,**{e.entity_id:x.days}) %}
{% endif %}
{% endfor %}
{{dict(rooms=ns.rooms,water=ns.water,ids=states.schedule|map(attribute='entity_id')|list)|to_json}}`
const key=s=>String(s||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'_')
const clock=s=>{
 if(s==='23:59:59.999999'||s==='24:00:00')return 1440
 if(typeof s!=='string'||!/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(s))return NaN
 return Number(s.slice(0,2))*60+Number(s.slice(3,5))
}
export function normalize(week,water=false){
 const plan={}
 let count=0,gaps=0
 for(const day of days){
  if(!Array.isArray(week?.[day]))throw Error('Incomplete week')
  let end=0
  plan[day]=week[day].map(s=>{
   const a=water?s[0]:clock(s.from),b=water?s[1]:clock(s.to)
   const target=water?null:s.data?.acorn_target??s.data?.temperature??s.data?.target_temperature
   if(![a,b].every(Number.isInteger)||a<end||b<=a||b>1440)throw Error('Invalid or overlapping times')
   if(!water&&(!Number.isFinite(target)||target<5||target>35))throw Error('Temperature missing or outside pilot range')
   if(a>end)gaps++
   end=b;count++
   return [a,b,target]
  })
  if(end<1440)gaps++
 }
 if(!count)throw Error('Empty programme')
 return {plan,count,gaps:water?null:gaps}
}
export function match(items,inventory,weeks,choices={}){
 return items.map(({id,room,role})=>{
  const water=role==='Cylinder',suffix=role==='Heating'?'heat':'cool'
  const bases=[key(inventory.rooms[id]),...room.split(',').map(key)].filter(Boolean)
  const candidates=inventory.ids.filter(s=>bases.some(b=>[b+'_'+suffix,'acorn_week_'+b+'_'+suffix].includes(s.slice(9))))
  const selected=water?id:choices[id]||(candidates.length===1?candidates[0]:null)
  const row={id,role,room,selected,candidates}
  if(!selected)return {...row,error:'Choose the correct schedule'}
  try{return {...row,...normalize(water?inventory.water[id]:weeks[selected],water)}}
  catch(e){return {...row,error:e.message}}
 }).map((row,_,all)=>all.some(r=>r.id!==row.id&&row.selected&&r.selected===row.selected)?{...row,error:'Duplicate source. Review room assignments'}:row)
}
export async function loadWeeks(inventory,fetcher=fetch){
 const ids=inventory.ids.filter(id=>/^schedule\.[a-z0-9_]+$/.test(id))
 if(ids.length>128)throw Error('Schedule limit exceeded')
 const result={}
 for(let i=0;i<ids.length;i+=32){
  const batch=ids.slice(i,i+32)
  const r=await fetcher('http://supervisor/core/api/services/schedule/get_schedule?return_response',{method:'POST',headers:{Authorization:'Bearer '+process.env.SUPERVISOR_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({entity_id:batch}),redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!r.ok)throw Error('Schedule service unavailable')
  const raw=(await r.json()).service_response
  for(const id of batch)if(raw?.[id])result[id]=raw[id]
 }
 return result
}
