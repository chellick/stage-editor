'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {mkdtempSync,statSync} = require('node:fs')
const {setTimeout:delay} = require('node:timers/promises')
const {launch,root,tmp} = require('./harness.cjs')
async function run(){
 const dir=mkdtempSync(path.join(tmp,'pptx-motion-'))
 const sample=path.join(dir,'Presentation.pptx')
 const exported=path.join(dir,'Edited.pptx')
 const engine=path.join(root,'engine')
 execFileSync('bun',['-e',`
    import {interoperabilitySample} from './packages/core/tests/io/formats/pptx/export/interop'
    import {renderNodesToPPTX} from '@open-pencil/core/io'
    const {graph,page,slides}=interoperabilitySample()
    const bytes=await renderNodesToPPTX(graph,page.id,slides.map(s=>s.id))
    await Bun.write(process.argv[1],bytes)
 `,sample],{cwd:engine})
 const {win,id,app,errors,network,shot,openFile,finish,menu,saveTo}=await launch({
   name:'pptx-motion',packaged:process.argv.includes('--release')
 })
 try{
   win.setDefaultTimeout(7500)
   await id('deck-tools').waitFor({timeout:18000})
   await app.evaluate(({app})=>{app.addRecentDocument=()=>{}})
   await openFile(sample)
   const slides=win.locator('[data-slide-id]')
   await slides.nth(1).waitFor()
   await slides.first().click()
   await id('properties-tab-animate').click()
   const effects=win.locator('[data-property="animate-step-expand"]')
   await effects.nth(5).waitFor()
   assert.equal(await effects.count(),6)
   await shot('stage-pptx-motion')
   await id('deck-play').click()
   await id('slides-present-current').click()
   await id('slides-presentation').waitFor()
   await delay(700)
   await shot('stage-pptx-load')
   for(const [index,time] of [1760,1070,840,1150].entries()){
     await win.keyboard.press('ArrowRight')
     await delay(time)
     if(index===2)await shot('stage-pptx-group')
   }
   await shot('stage-pptx-gradient')
   await win.keyboard.press('Escape')
   await id('slides-presentation').waitFor({state:'hidden'})
   await slides.first().click()
   const notes=id('slide-notes-field')
   await notes.fill('Motion roundtrip')
   await notes.blur()
   await saveTo(exported)
   await menu('Export PowerPoint…')
   const until=Date.now()+15000
   while(Date.now()<until&&!statSync(exported,{throwIfNoEntry:false})?.size) await delay(80)
   const result=execFileSync('bun',['-e',`
     import assert from 'node:assert/strict'
     import {readPPTXDocument} from './packages/core/src/io/formats/pptx/import'
     import {slideRows,timedBuild} from '@open-pencil/scene-graph/slides'
     const graph=readPPTXDocument({data: await Bun.file(process.argv[1]).bytes()})
     const [first,second]=slideRows(graph,graph.getPages()[0].id).flat()
     assert.equal(first.slide.notes,'Motion roundtrip')
     assert.equal(first.slide.transition.style,'SMART_ANIMATE')
     const fx=timedBuild(graph,first.id)
     assert.deepEqual(fx.map(v=>v.onClick),[false,true,true,true])
     assert.deepEqual(fx.flatMap(v=>v.layers.map(k=>Math.round(k.start*1000))),[140,120,180,1110,210,100])
     const group=graph.getChildren(fx[3].layers[0].id)
     assert.equal(group[1].text,'Keep grouped text editable')
     const title=graph.getChildren(second.id).find(v=>v.text==='Gradient title')
     assert.equal(title.fills[0].type,'GRADIENT_LINEAR')
     console.log('Reimported native timing, group, title, notes and Morph PASS')
   `,exported],{cwd:engine})
   console.log(result.toString())
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
 }catch(error){
   await shot('stage-pptx-motion-error').catch(()=>{})
   console.log((await win.locator('body').innerText()).slice(-900))
   throw error
 }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
