import {test} from 'node:test'
import assert from 'node:assert/strict'
import {forecasts,bindings} from './acorn/engine.mjs'
import {app} from './acorn/server.mjs'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const now=Date.now()
const line={id:'study',t:Array(25).fill(19.2),goal:Array(25).fill(20)}
const raw={issued:now,step:15,sync:true,rooms:[line,{...line,id:'spare'}],water:{t:Array(25).fill(50)},gateway:'observing',care:{at:now/1000,heat:2,fallback:1}}
const profile={items:[{role:'Heating',room:'Study'},{role:'Cooling',room:'Study, Guest'},{role:'Cylinder',room:'Tank'}],links:[{label:'guest',id:'spare'}]}
test('engine forecasts combine room roles and separate hot water',()=>{
 const data=forecasts(raw,profile,now)
 assert.equal(data.series.length,3)
 assert.equal(data.series[1].id,'spare')
 assert.equal(data.series[2].points[1].goal,null)
 assert.deepEqual(data.series[0].points.map(p=>p.at-now),[3600000,10800000,21600000])
 assert.equal(data.care.fallback,1)
 assert.equal(data.gateway,'observing')
})
test('stale or contradictory telemetry never substitutes a target',()=>{
 for(const patch of [{issued:now-900001},{issued:now+120001},{sync:false},{rooms:[line,line]},{step:0}]){
  assert.equal(forecasts({...raw,...patch},profile,now).series.length,0)
 }
 assert.equal(forecasts({...raw,care:{...raw.care,at:1}},profile,now).care,null)
 assert.equal(forecasts(raw,{items:[{role:'Heating',room:'Cellar'}]},now).series[0].points.length,0)
})
test('conflicting mappings rejected',()=>{
 assert.throws(()=>bindings(profile.items,[{label:'guest',id:'study'}]))
 assert.throws(()=>bindings(profile.items,[{label:'absent',id:'study'}]))
 assert.deepEqual(bindings(profile.items,profile.links),profile.links)
})
test('missing forecasts stay missing, with target and other rooms visible',()=>{
 const partial=structuredClone(raw)
 partial.rooms[0].t=partial.rooms[0].t.with(4,null)
 const result=forecasts(partial,profile,now)
 assert.equal(result.series[0].points[0].t,null)
 assert.equal(result.series[0].points[0].goal,20)
 assert.equal(result.series[1].points[0].t,19.2)
})
test('fresh install boots without engine and recovers using only fixed read endpoints',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'acorn-test-'))
 const calls=[]
 let fail=true
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  calls.push([url,opts.method])
  if(url==='http://supervisor/core/api/config')return Response.json({unit_system:{temperature:'°C'}})
  if(url!=='http://supervisor/core/api/template')throw Error()
  if(JSON.parse(opts.body).template.includes('sensor.acorn_engine_status')){
   if(fail)throw Error('engine down')
   return Response.json(raw)
  }
  return Response.json([])
 })
 const request=async()=>{
  const {server}=app(folder)
  const res={setHeader(){},writeHead(n){this.status=n},end(body){this.body=JSON.parse(body)}}
  await server.listeners('request')[0]({socket:{remoteAddress:'172.30.32.2'},url:'/setup',method:'GET'},res)
  assert.equal(res.status,200)
  return res.body
 }
 assert.equal((await request()).model.state,'offline')
 fail=false
 assert.equal((await request()).model.state,'current')
 assert.equal(calls.length,6)
 for(const [url,method] of calls)assert.ok((url.endsWith('/config')&&method==='GET')||(url.endsWith('/template')&&method==='POST'))
})
