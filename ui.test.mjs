import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {scan} from './acorn/server.mjs'
const html=fs.readFileSync(new URL('./acorn/index.html',import.meta.url),'utf8')
const source=html.split('<script>')[1].split('</script>')[0]
function fixture(id,area='Study',integration='thermostat',minutes=0){
 return {entity_id:'climate.'+id,area,integration,state:'off',last_reported:new Date(Date.now()-minutes*60000).toISOString(),attributes:{temperature:20,current_temperature:19,hvac_modes:['heat'],supported_features:1}}
}
test('reject uncertain time for suggestions, check integration even with neutral ID',()=>{
 const missing=fixture('missing');delete missing.last_reported
 const ds=scan([missing,fixture('late','Bath','thermostat',31),fixture('ahead','Hall','thermostat',-5),fixture('virtual','Kitchen','roommind'),fixture('fresh')])
 assert.deepEqual(ds.map(d=>d.suggest),[null,null,null,null,'Heating'])
 assert.match(ds[3].reason,/Controller/)
 assert.equal(ds[0].quality,'Unknown report time')
})
test('two heating controllers in one room require manual choice',()=>{
 const ds=scan([fixture('one'),fixture('two','study'),fixture('third','Hall')])
 const fn=source.slice(source.indexOf('function suggest'),source.indexOf('function summary'))
 assert.deepEqual(new Function('devices',fn+';return suggest(devices).map(x=>x.id)')(ds),['climate.third'])
})
test('escaped labels and count for one AC across two rooms',()=>{
 const fn=source.slice(source.indexOf('const esc'),source.indexOf('function page'))
 const {summary,esc}=new Function(fn+';return {summary,esc}')()
 assert.equal(summary([{room:'Study, Guest',role:'Cooling'},{room:'study',role:'Heating'},{room:'Guest',role:'Heating'},{room:'Tank',role:'Cylinder'}]),'2 rooms · 2 heating · 1 cooling · 1 hot water')
 assert.doesNotMatch(esc('"><img onerror=x>'),/[<>"]/)
})
// Exercise the actual event handlers in a minimal form harness, without network access.
export async function walkthrough(js,offline=false){
 const fields={msg:{},view:{set innerHTML(s){
   this.raw=s
   for(const [,tag,id] of s.matchAll(/<(\w+)[^>]* id="([^"]+)"/g)){
    const rest=s.split('id="'+id+'"')[1]
    const value=tag==='select'?(rest.split('</select>')[0].match(/<option selected>([^<]+)/)?.[1]||rest.match(/<option[^>]*>([^<]+)/)?.[1]):rest.split('>')[0].match(/value="([^"]*)"/)?.[1]
    fields[id]={value,style:{}}
   }
 }}}
 const get=id=>fields[id]
 const context={document:{getElementById:get},window:{scrollTo(){}},structuredClone,confirm:()=>true}
 if(!offline){
   const devices=scan([fixture('study'),fixture('hall','Hall')])
   let profile
   context.fetch=async(path,opt)=>{assert.equal(path,'./setup');if(opt?.method==='POST')profile=JSON.parse(opt.body)
   return {ok:true,json:async()=>({devices,profile,history:[],version:0})}}
 }
 await vm.runInNewContext(js,context)
 const click=id=>fields[id].onclick()
 click('suggestions')
 click('next')
 assert.ok(fields.tariff,fields.msg.textContent)
 click('next')
 const review=fields.view.raw
 await click('next')
 assert.match(fields.view.raw,/Your home at a glance/)
 click('back')
 assert.match(fields.view.raw,/Match devices/)
 click('back')
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(fields.view.raw,/Your home at a glance/)
 return review
}
test('setup wizard through review, save, edit and cancel',async()=>{
 const result=await walkthrough(source)
 assert.match(result,/2 rooms · 2 heating/)
})
