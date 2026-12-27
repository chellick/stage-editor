'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {mkdtempSync,statSync} = require('node:fs')
const {setTimeout:delay} = require('node:timers/promises')
const {launch,root,tmp} = require('./harness.cjs')

async function waitFor(fn,label,timeout=6400){
 const until=Date.now()+timeout
 while(Date.now()<until){if(await fn())return;await delay(60)}
 throw Error('Timed out waiting for '+label)
}

// Only synthetic ClipboardEvents and an in-memory Clipboard API. Never read or
// write the platform clipboard, even if an asynchronous operation falls back.
async function install(win){
 await win.evaluate(()=>{
   const clipboard={items:[],writes:0,reads:0,blocked:0,formats:{},
     async write(items){
       const formats={}
       for(const format of items[0].types)formats[format]=await (await items[0].getType(format)).text()
       this.items=items;this.formats=formats;this.writes++
     },
     async read(){this.reads++;return this.items},
     async writeText(text){this.formats={'text/plain':text};this.writes++},
     async readText(){this.reads++;return this.formats['text/plain']??''}
   }
   Object.defineProperty(navigator,'clipboard',{value:clipboard,configurable:true})
   window.testClipboard=clipboard
   const exec=document.execCommand.bind(document)
   document.execCommand=(command,...args)=>{
     if(/^(copy|cut|paste)$/i.test(command)){clipboard.blocked++;return false}
     return exec(command,...args)
   }
 })
 assert(await win.evaluate(()=>navigator.clipboard===window.testClipboard))
}

async function event(target,action,options={}){
 return target.evaluate((el,{action,options})=>{
   const recorded=window.testClipboard.formats
   const transfer=new DataTransfer()
   let html=recorded['text/html']??''
   if(options.external){
     // A different paste ID bypasses the in-memory snapshot, exercising the
     // actual Figma Kiwi parser and attached assets from a foreign document.
     html=html.replace(/\(figmeta\)(.*?)\(\/figmeta\)/,(_,raw)=>{
       const meta=JSON.parse(atob(raw));meta.pasteID++
       return '(figmeta)'+btoa(JSON.stringify(meta))+'(/figmeta)'
     })
   }
   if(options.bitmap)transfer.items.add(new File([Uint8Array.of(7,8,9)],'preview.png',{type:'image/png'}))
   if(html)transfer.setData('text/html',html)
   transfer.setData('text/plain',options.text??recorded['text/plain']??'Sample')
   const code='Key'+({copy:'C',cut:'X',paste:'V'})[action]
   const init={bubbles:true,cancelable:true,composed:true}
   const params={...init,code,key:code[3].toLowerCase(),ctrlKey:!!options.ctrl,metaKey:!options.ctrl,shiftKey:!!options.shift}
   el.dispatchEvent(new KeyboardEvent('keydown',params))
   const ev=new ClipboardEvent(action,{...init,clipboardData:transfer})
   el.dispatchEvent(ev)
   el.dispatchEvent(new KeyboardEvent('keyup',params))
   return ev.defaultPrevented
 },{action,options})
}

async function run(){
 const dir=mkdtempSync(path.join(tmp,'clipboard-'))
 const sample=path.join(dir,'Timeline.deck')
 const exported=path.join(dir,'Pasted.deck')
 const bun=(script,file)=>execFileSync('bun',['-e',script,file],{cwd:path.join(root,'engine'),encoding:'utf8'})
 bun("import {makeOfflineDeck} from './tests/helpers/export/offline-deck.ts'; await Bun.write(process.argv[1],await makeOfflineDeck())",sample)
 const {win,id,app,errors,network,shot,saveTo,openFile,finish,menu}=await launch({
   name:'clipboard',packaged:process.argv.includes('--release')
 })
 const notes=id('slide-notes-field')
 const slides=win.locator('[role=treeitem][data-slide-id]')
 const writes=()=>win.evaluate(()=>window.testClipboard.writes)
 const count=async n=>waitFor(async()=>await slides.count()===n,n+' slides')
 async function field(target,label){
   await target.focus()
   const before=await writes()
   for(const action of ['copy','cut','paste'])assert.equal(await event(target,action),false,label+' '+action)
   assert.equal(await writes(),before)
   console.log(label,'left clipboard untouched')
 }
 try{
   win.setDefaultTimeout(5800)
   await id('deck-tools').waitFor({timeout:18000})
   const roles=await app.evaluate(({app,Menu,BrowserWindow})=>{
     app.addRecentDocument=()=>{}
     BrowserWindow.getAllWindows()[0].setContentSize(1320,900)
     return Menu.getApplicationMenu().items.flatMap(item=>item.submenu?.items.map(it=>it.role?.toLowerCase())??[])
   })
   for(const role of ['copy','cut','paste','pasteandmatchstyle'])assert(roles.includes(role),'Missing '+role)
   await install(win)
   await openFile(sample)
   await count(4)
   await slides.last().click()
   await slides.first().click({modifiers:['Meta']})
   assert.equal(await event(slides.first(),'copy'),true)
   await waitFor(async()=>await writes()===1,'copy')
   const formats=await win.evaluate(()=>{
     const data=window.testClipboard.formats
     return {plain:data['text/plain'],bytes:data['text/html']?.length,figma:data['text/html']?.includes('(figma)')}
   })
   console.log('Slide formats',formats)
   assert(formats.figma&&formats.bytes>30000)
   await menu('New slide deck')
   await count(1)
   await slides.first().click()
   await event(slides.first(),'paste',{bitmap:true,external:true})
   await count(3)
   await waitFor(async()=>/DO NOT SHARE/.test(await notes.inputValue()),'notes')
   await shot('stage-clipboard-native')
   await field(notes,'speaker notes')
   await notes.blur()
   await slides.nth(1).click()
   await id('deck-play').click()
   await id('slides-present-current').click()
   const present=id('slides-presentation')
   await present.waitFor()
   for(const action of ['copy','paste','cut'])assert.equal(await event(present,action),false,action+' in Present')
   const clip=win.locator('[data-slot=media-control] video').first()
   await clip.waitFor({state:'attached'})
   await clip.evaluate(v=>v.play())
   await waitFor(async()=>await clip.evaluate(v=>v.videoWidth>0&&v.currentTime>.43),'video playback')
   await win.keyboard.press('Escape')
   await present.waitFor({state:'hidden'})
   await slides.nth(1).click()
   await event(slides.nth(1),'paste',{shift:true,text:'Plain text only'})
   await delay(240)
   await count(3)
   await saveTo(exported)
   await menu('Save')
   await waitFor(()=>statSync(exported,{throwIfNoEntry:false})?.size,'saved copy')
   const observed=JSON.parse(bun(`
    import {parseFigFile} from '@open-pencil/core/io/formats/fig'
    import {slideRows,readLayerLink,readSlideMedia} from '@open-pencil/scene-graph/slides'
    const g=await parseFigFile(await Bun.file(process.argv[1]).arrayBuffer())
    const [blank,a,b]=slideRows(g,g.getPages()[0].id).flat()
    const targets=g.getChildren(b.id)
    const layers=g.getChildren(a.id)
    console.log(JSON.stringify({
      start:a.id,
      jump:readLayerLink(targets.find(n=>n.name==='Jump to start'))?.value,
      textLink:targets.find(n=>n.text==='Go home')?.styleRuns[0]?.style.hyperlink?.value,
      animations:layers.filter(n=>n.animation).length,
      transition:a.slide.transition?.style,
      plain:layers.some(n=>n.text==='Plain text only'),
      video:readSlideMedia(layers.find(n=>n.name==='Clip'))?.start,
      posters:[...g.images.keys()].filter(k=>!k.startsWith('videos/')).length,
      media:[...g.images.keys()].filter(k=>k.startsWith('videos/')).length
    }))
   `,exported).trim())
   console.log('Reopened',observed)
   assert.equal(observed.jump,observed.start)
   assert.equal(observed.textLink,observed.start)
   assert.equal(observed.plain,true)
   assert.equal(observed.posters,1)
   assert.equal(observed.media,2)
   assert.equal(observed.video,.35)
   assert.equal(observed.transition,'SMART_ANIMATE')
   assert(observed.animations>=2)
   await slides.last().click()
   assert.equal(await event(slides.last(),'cut',{ctrl:true}),true)
   await count(2)
   await slides.last().click()
   assert.equal(await event(slides.last(),'paste',{ctrl:true}),true)
   await count(3)
   await win.keyboard.press('Meta+z');await count(2)
   await win.keyboard.press('Meta+z');await count(3)
   await slides.nth(1).click({button:'right'})
   await id('slides-copy').waitFor()
   await shot('stage-clipboard-menu')
   await id('slides-copy').click()
   await waitFor(async()=>await writes()===3,'context copy')
   await slides.last().click({button:'right'})
   await id('slides-paste').click()
   await count(4)
   console.log('Context paste, cut, paste and undo passed')
   await win.locator('[data-deck-tool=COMMENT]').click()
   await win.mouse.click(582,317)
   await field(win.locator('[data-slot=comment-composer] textarea').first(),'comment')
   await win.keyboard.press('Escape')
   await win.keyboard.press('Escape')
   await id('deck-actions').click()
   await win.locator('[data-actions-tab="plugins"]').click()
   await field(id('plugin-search'),'plugin search')
   await win.keyboard.press('Escape')
   await win.keyboard.press('Escape')
   await count(4)
   assert.equal(await win.evaluate(()=>window.testClipboard.blocked),0)
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
 }catch(error){
   await shot('stage-clipboard-error').catch(()=>{})
   console.log('count',await slides.count(),'body',(await win.locator('body').innerText()).slice(-900))
   throw error
 }finally{await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
