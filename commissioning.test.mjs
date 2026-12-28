import {test} from 'node:test'
import assert from 'node:assert/strict'
import {days,normalize,match,loadWeeks} from './acorn/programmes.mjs'
import {rehearse,adapter,evidence} from './acorn/commission.mjs'
import fs from 'node:fs'
const week=Object.fromEntries(days.map(day=>[day,[{from:'00:00:00',to:'23:59:59.999999',data:{temperature:20}}]]))
const item={role:'Heating',room:'Den',id:'climate.zone'}
const inventory={rooms:{'climate.zone':'study'},ids:['schedule.study_heat'],water:{}}
const dev={id:item.id,roles:['Heating'],quality:'Recent',now:20,target:19}
test('different home, different IDs and full days',()=>{
 const [r]=match([item],inventory,{'schedule.study_heat':week})
 assert.equal(r.count,7);assert.equal(r.gaps,0)
})
test('ambiguous binding is never guessed',()=>{
 const inv={...inventory,ids:[...inventory.ids,'schedule.den_heat']}
 assert.ok(match([item],inv,{})[0].error)
 assert.equal(match([item],inv,{'schedule.den_heat':week},{[item.id]:'schedule.den_heat'})[0].count,7)
})
test('conflicting schedule, absent temperatures and invalid periods',()=>{
 for(const period of [{from:'08:00',to:'07:00',data:{temperature:20}},{from:'08:00',to:'12:00',data:{}}])assert.throws(()=>normalize({...week,monday:[period]}))
 assert.throws(()=>normalize({...week,monday:[...week.monday,...week.monday]}))
 assert.throws(()=>normalize({}))
})
test('native water timer never becomes a temperature',()=>{
 const plan=normalize(Object.fromEntries(days.map(d=>[d,[[60,120]]])),true)
 assert.deepEqual(plan.plan.monday[0],[60,120,null])
})
test('service adapter only requests weekly schedules',async()=>{
 let hits=0
 await loadWeeks({ids:['climate.unit','schedule.den','switch.other']},async(url,req)=>{
  assert.equal(url,'http://supervisor/core/api/services/schedule/get_schedule?return_response')
  assert.deepEqual(JSON.parse(req.body),{entity_id:['schedule.den']});hits++;return {ok:true,json:async()=>({service_response:{}})}
 })
 assert.equal(hits,1)
})
test('restoration, lockout and occupied equipment simulation',()=>{
 const args={role:'Heating',mode:'idle',manual:false,conflict:false,deadlineMinutes:120,air:21,target:19,readback:18.5,restore:19,ready:true,stale:false}
 assert.match(rehearse(args),/simulated/)
 for(const patch of [{readback:null},{restore:null},{restore:20}])assert.match(rehearse({...args,...patch}),/locked/)
 for(const patch of [{role:'Cylinder'},{role:'Battery'},{manual:true},{conflict:true},{deadlineMinutes:5},{stale:true},{ready:false}])assert.equal(rehearse({...args,...patch}),'blocked')
})
test('seven-day evidence, duplicate buckets and stale readings',()=>{
 const now=Date.now(),samples=Array.from({length:2016},(_,i)=>({at:now-i*300000,values:[20],targets:[i?19:20]}))
 const result=evidence([item],[dev],samples.reverse(),now)
 assert.equal(result.rows[0].changes,1);assert.equal(result.review,true)
 assert.equal(result.control,false);assert.equal(result.battery,'external')
 samples[10]=samples[11]
 assert.equal(evidence([item],[dev],samples,now).review,false)
 assert.equal(adapter({...dev,quality:'Stale'},'Heating'),null)
})
test('commissioning display escapes room names',()=>{
 const src=fs.readFileSync('acorn/index.html','utf8')
 const panel=new Function('esc','p',src.slice(src.indexOf('function commissioningPanel'),src.indexOf('function timeLabel'))+';return commissioningPanel')(x=>x.replaceAll('<','&lt;'),{items:[{room:'<bad>',role:'Heating'}]})
 assert.ok(!panel({rows:[{recent:true}]}).includes('<bad>'))
})

import {scan,alignHistory,check} from './acorn/server.mjs'
const thermostat=(id='hall',attrs={})=>({entity_id:'climate.'+id,binding:'bridge-'+id,area:id,state:'heat',last_reported:new Date().toISOString(),attributes:{hvac_modes:['heat'],current_temperature:19.9,temperature:20,supported_features:1,...attrs}})
const heat=id=>({id:'climate.'+id,role:'Heating',room:id,emitter:'Radiator'})
const profile={items:[heat('hall'),heat('office')],ready:'06:00',start:'23:30',end:'05:30',tariff:'Off-peak'}
const prev=check(profile,scan([thermostat(),thermostat('office')]))
const hist=[{at:1,values:[18,22],targets:[19,21]}]
test('generic reversible thermostat reads correct limit for each role',()=>{
 const [a]=scan([{...thermostat('den',{temperature:null,hvac_modes:['heat_cool'],target_temp_low:18,target_temp_high:24,supported_features:2}),state:'heat_cool'}])
 assert.equal(adapter(a,'Heating').target,18)
 assert.equal(adapter(a,'Cooling').target,24)
 assert.equal(a.suggest,null)
})
test('reject inverted range and mismatched unit',()=>{
 assert.ok(scan([thermostat('a',{temperature:null,hvac_modes:['heat_cool'],target_temp_low:25,target_temp_high:20,supported_features:2})])[0].reason)
 assert.ok(scan([thermostat('b',{temperature_unit:'°F'})])[0].reason)
})
test('new stale device cannot join, existing gap recovers independently',()=>{
 const other=thermostat('office')
 const stale={...thermostat(),last_reported:null}
 const d=scan([stale,other])
 assert.throws(()=>check(profile,d))
 assert.equal(check(prev,d,prev).items.length,2)
 assert.equal(adapter(d[0],'Heating'),null)
 assert.ok(adapter(d[1],'Heating'))
 assert.ok(adapter(scan([thermostat()])[0],'Heating',prev.items[0].binding))
})
test('missing thermostat retained on save, manual removal respected',()=>{
 const d=scan([thermostat('office')])
 const a=check({...prev,ready:'07:00'},d,prev)
 assert.deepEqual(a.items,prev.items)
 const b=check({...a,items:[a.items[1]]},d,prev)
 assert.deepEqual(alignHistory(hist,a,b)[0].values,[22])
})
test('remapping and changing emitters affect only that room',()=>{
 for(const patch of [{room:'Other'},{emitter:'UFH'}]){
 const after={items:[prev.items[1],{...prev.items[0],...patch}]}
 assert.deepEqual(alignHistory(hist,prev,after),[{at:1,values:[22,null],targets:[21,null]}])
 }
})
test('replacement with reused ID cannot retain previous evidence',()=>{
 const d=scan([{...thermostat(),binding:'replacement'},thermostat('office')])
 assert.throws(()=>check(prev,d,prev))
 assert.equal(adapter(d[0],'Heating',prev.items[0].binding),null)
 const updated=check({...prev,items:[{...prev.items[0],binding:'replacement'},prev.items[1]]},d,prev)
 assert.deepEqual(alignHistory(hist,prev,updated)[0].values,[null,22])
})
test('old profiles preserve samples when first linked to registry',()=>{
 assert.deepEqual(alignHistory(hist,profile,prev),hist)
})
test('one room outage does not prevent independent review elsewhere',()=>{
 const now=Date.now()
 const samples=Array.from({length:2016},(_,i)=>({at:now-i*300000,values:[20,null]}))
 const r=evidence(prev.items,scan([thermostat()]),samples,now)
 assert.deepEqual(r.rows.map(x=>x.review),[true,false])
 assert.equal(r.control,false)
})
test('mixed home with one hub, local radiator, reversible AC and independent tank',()=>{
 const eq=[thermostat('living'),{...thermostat('study'),binding:'bridge-living'},thermostat('guest'),
 {...thermostat('duct',{hvac_modes:['cool','heat'],temperature:22}),area:'Living',integration:'melcloud_home'},
 {...thermostat('water',{temperature:52,current_temperature:47}),entity_id:'water_heater.tank'},
 {...thermostat('virtual'),integration:'roommind'},thermostat('dead',{current_temperature:null})]
 const ds=scan(eq)
 assert.deepEqual(ds.map(d=>d.suggest),['Heating','Heating','Heating','Cooling','Cylinder',null,null])
 const out=check({...profile,items:[{...heat('living'),emitter:'UFH'},heat('study'),heat('guest'),{id:'climate.duct',room:'living,study',role:'Cooling'},{id:'water_heater.tank',room:'Water',role:'Cylinder'}]},ds)
 assert.equal(out.items.length,5);assert.equal(out.battery,'external')
 assert.equal(out.mode,'observe')
})
test('late response cannot substitute a replacement during review',()=>{
 const old=scan([thermostat(),thermostat('office')])
 const changed=scan([{...thermostat(),binding:'another'},thermostat('office')])
 assert.throws(()=>check(check(profile,old),changed,prev))
})
test('reorder plus new zone preserves earlier values and leaves blanks',()=>{
 const updated={items:[prev.items[1],heat('new'),prev.items[0]]}
 assert.deepEqual(alignHistory([{at:5,values:[20,17]}],prev,updated),[{at:5,values:[17,null,20],targets:[null,null,null]}])
})
test('unavailable zone cannot be silently repurposed',()=>{
 const d=scan([thermostat('office')])
 assert.throws(()=>check({...prev,items:[{...prev.items[0],room:'Guest'}]},d,prev))
})

import {app} from './acorn/server.mjs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('upgrade an existing 0.4 profile, survive loss, edit, restart and reconnect',async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'acorn-pilot-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const old={...profile,version:1,mode:'observe',battery:'external',links:[]}
 fs.writeFileSync(join(dir,'setup.json'),JSON.stringify({profile:old,version:8,history:[{at:Date.now()-300000,values:[19,21]}]}))
 let online=[thermostat('office')]
 let service=app(dir,async()=>scan(online),'127.0.0.1')
 const request=async(body,key)=>{
  const req={socket:{remoteAddress:'127.0.0.1'},headers:{'x-acorn':key,'content-type':'application/json'},method:body?'POST':'GET',url:'/setup',setEncoding(){},async *[Symbol.asyncIterator](){yield JSON.stringify(body)}}
  const res={setHeader(){},writeHead(n){this.code=n},end(s){this.data=JSON.parse(s)}}
  await service.server.listeners('request')[0](req,res)
  assert.equal(res.code,200)
  return res.data
 }
 await service.sample()
 const snap=await request()
 assert.equal(snap.profile.items[1].binding,'bridge-office')
 assert.deepEqual(snap.history[1].values,[null,19.9])
 await request({...snap.profile,version:8,ready:'07:30',items:[...snap.profile.items].reverse()},snap.csrf)
 service=app(dir,async()=>scan(online),'127.0.0.1')
 online=[thermostat('office'),thermostat('hall',{current_temperature:17})]
 await service.sample()
 let after=await request()
 assert.deepEqual(after.history.map(s=>s.values),[[21,19],[19.9,null],[19.9,17]])
 assert.equal(after.profile.battery,'external')
 assert.equal(after.profile.ready,'07:30')
 online[0].binding='changed'
 await service.sample()
 after=await request()
 assert.deepEqual(after.history.at(-1).values,[null,17])
 assert.equal(after.commission.rows[0].recent,false)
 assert.equal(after.commission.rows[1].recent,true)
})
