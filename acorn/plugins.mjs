// Trusted modules only. Profiles select hardware, never supply executable plugins.
export class Registry {
  #plugins=new Map()
  register({key,priority=0,matches,read}) {
    if(!/^[a-z][a-z0-9_-]*$/.test(key)||this.#plugins.has(key)||!Number.isInteger(priority)||
       typeof matches!=='function'||typeof read!=='function') throw Error('Invalid plugin')
    this.#plugins.set(key,{key,priority,matches,read})
    return this
  }
  resolve(d,role,binding) {
    if(!d||d.reason||d.quality!=='Recent'||!d.roles?.includes(role)||
      !['Heating','Cooling','Cylinder'].includes(role)||binding&&d.binding!==binding||
      !/^(climate|water_heater)\.[a-z0-9_]+$/.test(d.id)||
      /predbat|inverter|battery/.test(d.id)||d.id.startsWith('water_heater.')!==(role==='Cylinder'))return null
    try{
      const ps=[...this.#plugins.values()].filter(p=>p.matches(d,role)).sort((a,b)=>b.priority-a.priority)
      if(!ps.length||ps[0].priority===ps[1]?.priority)return null
      const {measured,target}=ps[0].read(d,role)
      if(![measured,target].every(Number.isFinite))return null
      return {kind:d.id.split('.')[0],id:d.id,measured,target,plugin:ps[0].key,
        capabilities:{read:true,range:!!d.range,write:false,hardwareExpiry:false}}
    }catch{return null}
  }
}
const read=(d,r)=>({measured:d.now,target:d.targets?.[r]??d.target})
export const registry=new Registry()
for(const [key,kind] of [['ha_climate','climate'],['ha_cylinder','water_heater']])
  registry.register({key,matches:d=>d.id.startsWith(kind+'.'),read})
for(const [key,roles] of Object.entries({wundasmart:['Heating'],melcloud_home:['Cooling'],mypyllant:['Cylinder','Heating'],myvaillant:['Cylinder','Heating']}))
  registry.register({key,priority:1,matches:(d,r)=>d.integration===key&&roles.includes(r),read})

// Debounce recovery by source timestamp. Repeated polls are not fresh evidence.
export function observe(items,devices,prior=[],now=Date.now()){
  const seen=new Set()
  return items.map(({id,role,binding})=>{
    const matches=devices.filter(d=>d.id===id)
    const d=matches.length===1?matches[0]:null
    const sample=registry.resolve(d,role,binding)
    const stamp=typeof d?.reported==='string'?Date.parse(d.reported):d?.reported
    const unique=binding+':'+role+':'+id
    const prev=prior.find(x=>x.key===unique)
    const valid=!!(sample&&binding&&Number.isFinite(stamp)&&stamp<=now&&now-stamp<=1800000&&
      !seen.has(id)&&(!prev?.last||stamp>=prev.last))
    seen.add(id)
    const fresh=valid&&(!prev?.last||stamp>prev.last)
    const count=valid?Math.min(2,(prev?.count||0)+Number(fresh)):0
    const state=!valid?'check device':count<2?'confirming':'observed'
    return {key:unique,plugin:sample?.plugin??null,last:fresh?stamp:prev?.last??null,count,state,
      replan:count===2&&prev?.count!==2,control:false}
  })
}
export function diagnostic(rows){
  const pending=rows.filter(r=>r.state!=='observed').length
  return {devices:rows.length,pending,replan:rows.some(r=>r.replan),control:false,battery:'external'}
}
// Test independent device expiry with timestamped observations from a separate witness.
