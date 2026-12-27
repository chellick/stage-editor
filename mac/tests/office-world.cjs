'use strict'
// Exercise the ordinary native menu paths with an independent, macro-free python-pptx file.
const assert=require('node:assert/strict')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const {mkdtempSync,statSync,readFileSync}=require('node:fs')
const {setTimeout:delay}=require('node:timers/promises')
const {launch,root,tmp}=require('./harness.cjs')
const sharp=require('../../engine/tools/generate/brand/node_modules/sharp')

async function eventually(fn,label,timeout=14000){
  const until=Date.now()+timeout
  do{if(await fn())return;await delay(60)}while(Date.now()<until)
  throw new Error('Timed out waiting for '+label)
}

function validate(deck,pptx){
  const result=execFileSync('bun',['-e',`
    import assert from 'node:assert/strict'
    import {readPPTXDocument} from './packages/core/src/io/formats/pptx/import'
    import {readChart,readTable} from '@open-pencil/core/io'
    import {parseFigFile} from '@open-pencil/core/io/formats/fig'
    import {slideRows,timedBuild,readLayerLink,readSlideMedia} from '@open-pencil/scene-graph/slides'
    import {videoAssetKey} from '@open-pencil/scene-graph/images'
    import {textListItems} from '@open-pencil/scene-graph/text'
    import {initCodec} from '@open-pencil/kiwi/fig/codec'
    await initCodec()
    const clip=await Bun.file('tests/fixtures/media/red-blue.webm').bytes()
    const archive=await parseFigFile(await Bun.file(process.argv[1]).arrayBuffer())
    const office=readPPTXDocument({data: await Bun.file(process.argv[2]).bytes()})
    for(const graph of [archive,office]){
      const slides=slideRows(graph,graph.getPages()[0].id).flat()
      assert.equal(slides.length,6)
      const layers=(i)=>graph.getChildren(slides[i].id)
      const body=layers(0).find(n=>n.text.startsWith('Priority'))
      assert.deepEqual(textListItems(body.text,body.textParagraphs).map(i=>i.marker),['•','–','–','•','1.','2.'])
      assert(body.styleRuns.some(r=>r.style.hyperlink?.value==='https://example.org/quarter'))
      assert.equal(readLayerLink(layers(0).find(n=>readLayerLink(n))).value,slides[3].id)
      const group=layers(1).find(n=>n.name==='Portfolio')
      const ring=graph.getChildren(group.id).find(n=>n.name==='DONUT')
      assert.equal(ring.vectorNetwork.regions[0].loops.length,2)
      const charts=layers(2).map(readChart).filter(Boolean)
      assert.deepEqual(charts.map(c=>c.kind),['column','line','bar','donut'])
      assert.deepEqual(charts[1].series[0].values,[-3,1,-2,5])
      assert.equal(layers(3).map(readTable).find(Boolean).cells['0:0'].colSpan,2)
      const media=layers(4).map(readSlideMedia).find(Boolean)
      assert.deepEqual(Buffer.from(graph.images.get(videoAssetKey(media.hash))), Buffer.from(clip))
      assert.deepEqual(timedBuild(graph,slides[5].id).map(k=>k.onClick),[true,true,true])
      for(const [index,s] of slides.entries()){
         assert(s.slide.notes.includes('Chapter '+(index+1)))
         assert(s.slide.notes.includes('Ответить на вопросы'))
         assert.deepEqual(s.slide.notesFormat.marks.map(m=>m.format),[1,2,8])
      }
    }
    console.log('Six imported slides survived Save and Export with editable content')
  `,deck,pptx],{cwd:path.join(root,'engine')})
  console.log(result.toString())
}

async function run(){
 const dir=mkdtempSync(path.join(tmp,'office-world-'))
 const sample=path.join(dir,'Independent.pptx')
 const deck=path.join(dir,'Imported.deck')
 const exported=path.join(dir,'Roundtrip.pptx')
 execFileSync(process.env.STAGE_TEST_PYTHON||'python3',[path.join(root,'mac/tests/office-fixture.py'),sample])
 const original=readFileSync(sample)
 const {app,win,id,network,errors,shot,openFile,menu,saveTo,finish}=await launch({
   name:'office-world',packaged:process.argv.includes('--release')
 })
 const slides=win.locator('[data-slide-id]')
 const notes=id('slide-notes-field')
 async function select(index){
   await slides.nth(index).click()
   await eventually(async()=> (await notes.innerText()).includes('Chapter '+(index+1)),'slide '+(index+1))
   await delay(260)
 }
 async function start(){
   await id('deck-play').click()
   await id('slides-present-current').click()
   await id('slides-presentation').waitFor()
   await delay(600)
 }
 async function stop(){
   await win.keyboard.press('Escape')
   await id('slides-presentation').waitFor({state:'hidden'})
 }
 async function save(file,command){
   await saveTo(file)
   await menu(command)
   await eventually(()=>statSync(file,{throwIfNoEntry:false})?.size,command)
 }
 async function countInk(){
   const img=await win.screenshot({scale:'css'})
   const {data,info}=await sharp(img).removeAlpha().raw().toBuffer({resolveWithObject:true})
   // Restrict inspection to the body of the 4:3 slide, excluding controls and black bars.
   const h=Math.min(info.height,info.width*3/4), w=h*4/3
   const left=(info.width-w)/2,top=(info.height-h)/2
   let count=0
   for(let y=Math.ceil(top+h*.21);y<top+h*.7;y++){
     for(let x=Math.ceil(left+w*.04);x<left+w*.9;x++){
       const i=(y*info.width+x)*3
       if(data[i]<165&&data[i+1]<210)count++
     }
   }
   return count
 }
 try{
   win.setDefaultTimeout(7500)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor({timeout:18000})
   await openFile(sample)
   await slides.nth(5).waitFor()
   await select(0)
   assert.match(await notes.locator('strong').innerText(),/Chapter 1/)
   assert.match(await notes.locator('em').innerText(),/Discuss the estimates/)
   assert.match(await notes.locator('u').innerText(),/Speaker only/)
   assert.equal(await notes.locator('li').count(),2)
   await shot('stage-office-world-report')
   await start()
   await win.locator('[data-slide-link="URL"]').first().waitFor()
   await win.locator('[data-slide-link="NODE"]').first().click()
   await eventually(async()=>/4\s*\/\s*6/.test(await id('show-overview').innerText()),'internal title link')
   await stop()
   for(const [i,name] of ['vectors','charts','table'].entries()){
     await select(i+1)
     await shot('stage-office-world-'+name)
   }
   await select(4)
   await start()
   const overlay=win.locator('[data-slot="media-control"]')
   const video=overlay.locator('video')
   if(await video.evaluate(v=>v.paused))await overlay.getByRole('button',{name:'Play or pause'}).click({position:{x:10,y:12}})
   await eventually(()=>video.evaluate(v=>v.currentTime>.25&&v.videoWidth>0),'embedded clip')
   await shot('stage-office-world-media')
   await stop()
   await select(5)
   await id('properties-tab-animate').click()
   const effects=win.locator('[data-property="animate-step-expand"]')
   await effects.nth(2).waitFor()
   assert.equal(await effects.count(),3)
   await shot('stage-office-world-timeline')
   await start()
   const counts=[await countInk()]
   for(let i=1;i<=3;i++){
     await win.keyboard.press('ArrowRight')
     await delay(860)
     const label=await id('show-overview').locator('span[aria-label]').getAttribute('aria-label')
     assert.deepEqual(label.match(/\d+/g).map(Number),[i,3])
     counts.push(await countInk())
   }
   console.log('Ink pixels for 0–3 paragraphs',counts)
   assert(counts.slice(1).every((n,i)=>n>counts[i]+150))
   await shot('stage-office-world-built')
   await stop()
   await save(deck,'Save')
   await save(exported,'Export PowerPoint…')
   assert.deepEqual(readFileSync(sample),original)
   validate(deck,exported)
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
 }catch(error){
   await shot('stage-office-world-error').catch(()=>{})
   console.log((await win.locator('body').innerText()).slice(-900))
   throw error
 }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
