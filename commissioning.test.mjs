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
