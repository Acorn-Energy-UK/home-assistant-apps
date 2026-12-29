import test from 'node:test'
import assert from 'node:assert/strict'
import {scan,check} from './acorn/server.mjs'
import {Registry,registry,observe,diagnostic} from './acorn/plugins.mjs'
const now=Date.now()
function home(n,cooling,tank){
 const devices=[],items=[]
 for(let i=0;i<n+cooling+Number(tank);i++){
  const role=i<n?'Heating':i<n+cooling?'Cooling':'Cylinder',water=role==='Cylinder'
  const id=(water?'water_heater.':'climate.')+'unit_'+i
  const binding='binding'+i
  items.push({role,room:'Room '+i,id,binding,emitter:'Radiator'})
  devices.push({entity_id:id,binding,integration:i%2?'other':water?'mypyllant':i<n?'wundasmart':'melcloud_home',
    last_reported:new Date(now).toISOString(),state:water?'auto':'off',
    attributes:{current_temperature:water?45:21,temperature:water?50:20,hvac_modes:[i<n?'heat':'cool'],supported_features:1}})
 }
 const d=scan(devices,'°C',now)
 return [check({items,tariff:'Fixed',ready:'06:45',start:'00:00',end:'05:00'},d).items,d]
}
for(const args of [[1,0,false],[0,2,false],[0,0,true],[4,0,true],[12,5,true],[25,10,true]]){
 test('installation '+args,()=>{
  const [items,d]=home(...args)
  const a=observe(items,d,[],now)
  assert.equal(a.length,d.length)
  assert.ok(a.every(x=>x.plugin&&x.count===1))
  assert.equal(diagnostic(observe(items,d,a,now+1000)).replan,false)
  const b=observe(items,d.map(x=>({...x,reported:now+1000})),a,now+1000)
  assert.deepEqual(diagnostic(b),{devices:d.length,pending:0,replan:true,control:false,battery:'external'})
  assert.ok(Buffer.byteLength(JSON.stringify(diagnostic(b)))<255)
 })
}
test('stale, replaced and missing hardware stops observation and requires two new samples',()=>{
 const [i,d]=home(1,0,false)
 let a=observe(i,d,[],now)
 for(const bad of [[],[{...d[0],binding:'new'}],[{...d[0],reported:now-1900000}],[d[0],d[0]]]){
   a=observe(i,bad,a,now)
   assert.equal(a[0].state,'check device')
 }
 for(let n=1;n<=3;n++){
   a=observe(i,[{...d[0],reported:now+n}],a,now+n)
   assert.equal(a[0].replan,n===2)
 }
})
test('priority, collisions, unsupported device and battery isolation',()=>{
 const [,d]=home(1,0,false)
 const reg=new Registry(),p={key:'custom',matches:()=>true,read:()=>({target:20,measured:19})}
 reg.register(p)
 assert.equal(reg.resolve(d[0],'Heating').plugin,'custom')
 assert.throws(()=>reg.register(p))
 reg.register({...p,key:'other'})
 assert.equal(reg.resolve(d[0],'Heating'),null)
 assert.equal(registry.resolve({...d[0],id:'climate.battery'},'Heating'),null)
 assert.equal(registry.resolve(d[0],'Cylinder'),null)
})
import {app} from './acorn/server.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
test('restart, outage, repeated reports and automatic confirmation after reconnect',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'setup-restart-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const [items,d]=home(1,0,false)
 const file=path.join(dir,'setup.json')
 fs.writeFileSync(file,JSON.stringify({version:1,profile:{items},history:[]}))
 const read=()=>JSON.parse(fs.readFileSync(file)).plugins[0]
 let down=false,at=Date.now()-12000
 const feed=async()=>{if(down)throw Error('offline')
   return [{...d[0],reported:new Date(at).toISOString()}]}
 await app(dir,feed).sample()
 assert.equal(read().count,1)
 const after=app(dir,feed)
 await after.sample()
 assert.equal(read().count,1)
 at+=2000
 await after.sample()
 assert.equal(read().state,'observed')
 down=true
 await after.sample()
 assert.equal(read().count,0)
 down=false
 for(let k=1;k<=2;k++){
  at+=2000
  await after.sample()
  assert.equal(read().replan,k===2)
  assert.equal(read().control,false)
 }
})
