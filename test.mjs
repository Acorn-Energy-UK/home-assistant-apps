import {test} from 'node:test'
import assert from 'node:assert/strict'
import {scan,check,app} from './acorn/server.mjs'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const device=(entity_id,state='off',attributes={})=>({entity_id,state,last_reported:new Date().toISOString(),attributes:{hvac_modes:['heat','cool'],supported_features:1,current_temperature:20,temperature:21,...attributes}})
let devices=scan([device('climate.one'),device('climate.two'),device('water_heater.tank')])
const row=(id,role,room)=>({id,role,room,emitter:'UFH'})
const p={version:0,ready:'07:00',tariff:'Off-peak',start:'23:30',end:'05:30',items:[row('climate.one','Heating','Study'),row('climate.two','Cooling','Study, Guest'),row('water_heater.tank','Cylinder','Tank')]}
test('discovery rejects virtual, unavailable and incomplete devices',()=>{
 const rows=scan([device('climate.roommind_a'),device('climate.floor_circuit_1'),device('climate.a','unknown'),device('climate.b','unavailable'),device('climate.c','off',{temperature:null}),device('water_heater.a','off',{current_temperature:null}),device('climate.d','heat',{supported_features:0}),device('switch.battery')])
 assert.equal(rows.length,7);assert.ok(rows.every(r=>r.reason));assert.ok(scan([device('climate.x')],'°F')[0].reason)
})
test('shared AC, midnight tariff and external battery',()=>{
 const a=check({...p,battery:'write'},devices)
 assert.equal(a.battery,'external');assert.equal(a.mode,'observe');assert.equal(a.items.length,3)
})
test('duplicates, invalid times and injected device IDs',()=>{
 for(const items of [[],[p.items[0],p.items[0]],[p.items[0],row('climate.two','Heating',' study ')],[row('switch.battery','Heating','B')],[row('climate.one','Heating','A,B')],[row('water_heater.tank','Heating','A')]])assert.throws(()=>check({...p,items},devices))
 assert.throws(()=>check({...p,ready:'25:00'},devices))
})
test('ingress access, save, conflicts, outages, restart, reset',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'acorn-'))
 let failed=false
 async function run(peer){
 const {server,sample}=app(folder,async()=>{if(failed)throw Error();return devices},peer)
 async function call(url,csrf,obj){
 const req={socket:{remoteAddress:'127.0.0.1'},method:csrf?'POST':'GET',url,headers:{'content-type':'application/json','x-acorn':csrf},setEncoding(){},async *[Symbol.asyncIterator](){yield JSON.stringify(obj)}}
 const res={setHeader(){},writeHead(n){this.status=n},end(s){this.body=s},json(){return JSON.parse(this.body)}}
 await server.listeners('request')[0](req,res)
 return res
 }
 return {sample,get:()=>call('/setup'),post:(csrf,obj=p)=>call('/setup',csrf,obj),page:()=>call('/')}
 }
 assert.equal((await (await run()).get()).status,403)
 let a=await run('127.0.0.1')
 const page=(await a.page()).body.toString()
 new Function(page.split('<script>')[1].split('</script>')[0])
 assert.equal((await a.post('wrong')).status,403)
 const {csrf}=await (await a.get()).json()
 assert.equal((await a.post(csrf)).status,200)
 assert.equal((await a.post(csrf)).status,409)
 await a.sample()
 const original=devices[0].quality
 devices[0].quality='Report over 30 min old'
 await a.sample()
 devices[0].quality=original
 failed=true;await a.sample();assert.equal((await a.get()).status,503);failed=false
 const b=await run('127.0.0.1'),d=await (await b.get()).json()
 assert.deepEqual(d.history.map(x=>x.values),[[20,20,20],[null,20,20],[null,null,null]])
 assert.equal((await b.post(d.csrf,{version:1,reset:true})).status,200)
 assert.equal((await (await b.get()).json()).profile,null)
})

import './commissioning.test.mjs'
