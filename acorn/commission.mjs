// Read capability only. No transport or arbitrary service argument.
export function adapter(device,role,binding){
 if(binding&&device?.binding!==binding)return null
 const target=device?.targets?.[role]??device?.target
 if(!device||!device.roles.includes(role)||device.reason||device.quality!=='Recent'||!Number.isFinite(device.now)||!Number.isFinite(target))return null
 if(role==='Cylinder'?!device.id.startsWith('water_heater.'):!device.id.startsWith('climate.'))return null
 return {kind:role==='Cylinder'?'water_heater':'climate',id:device.id,measured:device.now,target}
}
export function evidence(items,devices,history,now=Date.now()){
 const buckets=new Map()
 const current=Math.floor(now/300000)
 for(const row of history){
  const b=Math.floor(row.at/300000)
  if(b<=current&&b>current-2016&&row.at<=now)buckets.set(b,row)
 }
 const rows=items.map((item,i)=>{
  const live=adapter(devices.find(d=>d.id===item.id),item.role,item.binding)
  const usable=[...buckets.values()].filter(r=>Number.isFinite(r.values[i])).length
  const seen=[...buckets.values()].filter(r=>Number.isFinite(r.targets?.[i]))
  const changes=seen.filter((r,j)=>j>0&&r.at-seen[j-1].at<=360000&&r.at>seen[j-1].at&&r.targets[i]!==seen[j-1].targets[i]).length
  return {id:item.id,usable,changes,recent:!!live,review:!!live&&usable===2016}
 })
 return {rows,review:rows.length>0&&rows.every(r=>r.recent&&r.usable===2016),control:false,battery:'external'}
}
// Isolated model for exercising command/readback/restoration cases without sending commands.
export function rehearse({role,mode,manual,conflict,deadlineMinutes,air,target,readback,restore,ready,stale}){
 if(role!=='Heating'||mode!=='idle'||manual!==false||conflict!==false||ready!==true||stale!==false||
 ![deadlineMinutes,air,target].every(Number.isFinite)||deadlineMinutes<90||air-target<1||target<10||target>30)return 'blocked'
 if(readback!==target-0.5||restore!==target)return 'locked for review'
 return 'simulated restoration observed'
}
