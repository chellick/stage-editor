'use strict'
const {launch,root,tmp,evidence}=require('./harness.cjs')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const {setTimeout:pause}=require('node:timers/promises')
const load=require('node:module').createRequire(path.join(root,'engine/package.json'))
const {Client}=load('@modelcontextprotocol/client')
const {StdioClientTransport}=load('@modelcontextprotocol/client/stdio')
const sharp=require('../../engine/tools/generate/brand/node_modules/sharp')
const {execute}=require('./execute.cjs')
const latest=process.argv.includes('--new')
const series=latest?['lab','noir','ledger','echo','rush','court']:['forma','apollo','fuji','gridline','cyanotype','split']
const counts=latest?[0,5,0,0,4,0]:[6,5,5,0,6,4]
const probe=process.argv.includes('--probe')
const packaged=probe||process.argv.includes('--release')
const adapter=path.join(root,packaged&&!probe?'release/Stage-MCP.cjs':'mac/mcp/server.cjs')
async function sheet(images,file,width,columns){
 const height=width/16*9
 const rows=Math.ceil(images.length/columns)
 const margin=16
 const tiles=await Promise.all(images.map(async (image,i)=>({
   top:margin+Math.floor(i/columns)*(height+margin),left:margin+(i%columns)*(width+margin),
   input:await sharp(image).resize(width,height).png().toBuffer()
 })))
 await sharp({create:{width:columns*(width+margin)+margin,height:rows*(height+margin)+margin,channels:3,background:'#d9d9d9'}})
  .composite(tiles).png().toFile(path.join(evidence,file+'.png'))
}
async function run(){
 const h=await launch({name:latest?'editions-new':'editions',packaged,probe,locale:process.argv.includes('--en')?'en-US':'ru'})
 const {app,win,id,menu,shot,profile}=h
 const client=new Client({name:'stage-templates',version:'1.0'})
 async function call(name,args={}){
   const reply=await client.callTool({name,arguments:args})
   if(reply.isError)throw Error(name+' '+reply.content[0].text)
   const part=reply.content[0]
   if(part.type==='image')return Buffer.from(part.data,'base64')
   return JSON.parse(part.text)
 }
 const example=path.join(fs.mkdtempSync(path.join(tmp,'editions-')),'Stage Editions.deck')
 async function count(n){
   for(let i=0;i<60;i++){
     if((await call('get_deck')).slides.length===n)return
     await pause(120)
   }
   assert.equal((await call('get_deck')).slides.length,n)
 }
 const choose=name=>win.locator('[data-template="'+name+'"]').first().click()
 const cover=[]
 try{
   win.setDefaultTimeout(9500)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1440,900);app.hide()})
   await id('deck-tools').waitFor({timeout:35000})
   await client.connect(new StdioClientTransport({command:process.execPath,args:[adapter,'--profile='+profile]}))
   await pause(500)
   const ready=async()=>{
     await win.locator('[data-layout]').first().waitFor()
     await win.locator('[data-layout] img').evaluateAll(nodes=>Promise.all(nodes.map(img=>img.decode())))
     assert.equal(await win.locator('[data-layout]').count(),10)
   }
   for(const [index,name] of series.entries()){
     await id('slides-templates').click()
     if(index===0){
       await id('gallery-search').fill(latest?'Vision Lab':process.argv.includes('--en')?'architecture':'архитектура')
       assert.equal(await win.locator('[data-template]').count(),1)
     }
     await choose(name)
     await ready()
     if(!index){
       await win.locator('[data-layout]').first().click()
       await count(2)
       await pause(400)
       await shot(latest?'edition-new-cover':'edition-cover')
       await menu('Undo')
       await count(1)
       await id('deck-fill-blank').click()
       await id('gallery-back').click()
       await choose(name)
       await ready()
     }
     await id('gallery-add-all').click()
     await count((index+1)*10)
     await pause(400)
     if(!index){
       await menu('Undo')
       await count(1)
       await menu('Redo')
       await count(10)
       await pause(360)
     }
     const deck=await call('get_deck')
     assert.equal(deck.slides.length,(index+1)*10)
     const designs=deck.slides.slice(-10)
     assert.equal(deck.activeSlideId,designs[0].id,'New collection should follow the selected slide')
     const images=[]
     for(const slide of designs){
       const png=await call('preview_slide',{document:deck.document,slideId:slide.id})
       assert.equal(png.readUInt32BE(16),1280)
       images.push(png)
     }
     await sheet(images,'edition-'+name,384,2)
     cover.push(images[0])
     await call('focus_slide',{document:deck.document,slideId:designs.at(-1).id})
     console.log('PASS',name,'ten slides rendered')
   }
   await sheet(cover,latest?'editions-new':'editions',512,3)
   const metadata=`const slides=figma.getSlideGrid().flat()
let summary=[]
for(let index=0;index<slides.length;index+=10){
  const hashes=new Set()
  let text=0
  for(const s of slides.slice(index,index+10)){
    for(const n of s.children){
      if(n.type==='TEXT')text++
      if(n.fills&&n.fills[0]?.type==='IMAGE'){
        const hash=n.fills[0].imageHash
        const media=figma.getImageByHash(hash)
        if(!media)throw Error('Missing media')
        hashes.add(hash)
      }
    }
  }
  summary.push([text,hashes.size])
}
figma.closePlugin(JSON.stringify(summary))`
   const measure=async()=>JSON.parse(await execute(h,metadata))
   const before=await measure()
   assert.deepEqual(before.map(x=>x[1]),counts)
   assert(before.every(row=>row[0]>10))
   await h.saveTo(example)
   await menu('Save')
   for(let i=0;i<80&&!fs.statSync(example,{throwIfNoEntry:false})?.size;i++)await pause(100)
   assert(fs.statSync(example).size>1e6)
   const original=await call('get_deck')
   const copy=path.join(path.dirname(example),'Reopened.deck')
   fs.copyFileSync(example,copy)
   await h.openFile(copy)
   await pause(650)
   for(let i=0;i<40&&(await call('get_deck')).document===original.document;i++)await pause(100)
   assert.notEqual((await call('get_deck')).document,original.document)
   await count(60)
   assert.deepEqual(await measure(),before)
   console.log('PASS',before,'editable layers and distinct photos',example)
   const reopened=await call('get_deck')
   await call('focus_slide',{document:reopened.document,slideId:reopened.slides[latest?10:0].id})
   const geometry=`const picture=stage.currentSlide.children[0]
figma.currentPage.selection=[picture]
figma.closePlugin(JSON.stringify([picture.x,picture.y,picture.width,picture.height,picture.fills[0].type]))`
   const originalBox=JSON.parse(await execute(h,geometry))
   assert.equal(originalBox[4],'IMAGE')
   const [chooser]=await Promise.all([win.waitForEvent('filechooser'),id('media-look-choose').click()])
   await chooser.setFiles(path.join(root,'engine/tests/fixtures/media/split.webm'))
   await win.locator('[data-property=media]').first().waitFor()
   assert.deepEqual(JSON.parse(await execute(h,geometry)),[...originalBox.slice(0,4),'VIDEO'])
   await menu('Undo')
   await pause(280)
   assert.deepEqual(JSON.parse(await execute(h,geometry)),originalBox)
   console.log('PASS replacing a template photograph with a video keeps its frame and undoes cleanly')
   assert.deepEqual(h.errors,[])
   assert.deepEqual(h.network,[])
 }catch(e){await shot('editions-error').catch(()=>{});console.error((await win.locator('body').innerText()).slice(-660));throw e}
 finally{await client.close();await h.finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
