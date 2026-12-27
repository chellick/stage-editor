'use strict'
const { chromium }=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path')
const { pathToFileURL }=require('node:url')
const {execFileSync}=require('node:child_process')
const {readFileSync,mkdtempSync,statSync,copyFileSync}=require('node:fs')
const { setTimeout: delay }=require('node:timers/promises')
const { launch,evidence,root,tmp }=require('./harness.cjs')
async function eventually(fn,label,timeout=8200){
 const until=Date.now()+timeout
 do{if(await fn())return;await delay(60)}while(Date.now()<until)
 throw Error('Timed out waiting for '+label)
}
async function run(){
 const dir=mkdtempSync(path.join(tmp,'notes-'))
 const sample=path.join(dir,'Talk.deck')
 const exported=path.join(dir,'Edited.deck')
 const copy=path.join(dir,'Speaker.deck')
 const publicFile=path.join(dir,'Public.html')
 const privateFile=path.join(dir,'Speaker.html')
 const bun=(script,file)=>execFileSync('bun',['-e',script,file],{cwd:path.join(root,'engine'),encoding:'utf8'}).trim()
 bun("import {makeOfflineDeck} from './tests/helpers/export/offline-deck.ts'; await Bun.write(process.argv[1],await makeOfflineDeck())",sample)
 const {win,id,app,errors,shot,saveTo,openFile,menu,finish,network}=await launch({
   name:'speaker-notes',packaged:process.argv.includes('--release')
 })
 const notes=id('slide-notes-field')
 const tool=name=>win.locator('[data-format="'+name+'"]')
 const slides=win.locator('[data-slide-id]')
 const text='Открытие\nОтчёт\nВопросы\nPRIVATE <script>Never share</script>'
 let browser,page,speaker
 const offlineErrors=[]
 const rich=win.locator('[data-rich-notes]')
 async function select(word){
   await notes.evaluate((field,word)=>{
     if(field instanceof HTMLTextAreaElement){
       const i=field.value.indexOf(word)
       if(i<0)throw Error('Missing word in text')
       field.focus()
       field.setSelectionRange(i,i+word.length)
       return
     }
     field.focus()
     const walker=document.createTreeWalker(field,NodeFilter.SHOW_TEXT)
     while(walker.nextNode()){
       const n=walker.currentNode
       const i=n.textContent.indexOf(word)
       if(i>=0){
         document.getSelection().setBaseAndExtent(n,i,n,i+word.length)
         return
       }
     }
     throw Error('Missing word in rich field '+word)
   },word)
 }
 async function saved(file){
   await eventually(()=>statSync(file,{throwIfNoEntry:false})?.size,'new file '+path.basename(file),16000)
 }
 async function check(container){
   await eventually(async()=>await container.locator('strong').count()>0,'bold text')
   assert.equal(await container.locator('strong').first().innerText(),'Открытие')
   assert.equal(await container.locator('u').first().innerText(),'Открытие')
   assert.equal(await container.locator('em').first().innerText(),'Отчёт')
   assert.equal(await container.locator('mark').first().innerText(),'Вопросы')
   assert.equal(await container.locator('ul li').count(),1)
   assert.equal(await container.locator('script').count(),0)
   assert.match(await container.innerText(),/PRIVATE <script>Never share<\/script>/)
 }
 try{
   win.setDefaultTimeout(5800)
   await app.evaluate(({app,BrowserWindow})=>{app.addRecentDocument=()=>{};BrowserWindow.getAllWindows()[0].setContentSize(1320,900)})
   await id('deck-tools').waitFor({timeout:18000})
   await openFile(sample)
   await slides.nth(3).waitFor()
   await slides.first().click()
   await notes.fill(text)
   await select('Открытие')
   await id('notes-format').click()
   await tool('bold').click()
   await rich.waitFor()
   await eventually(()=>win.evaluate(()=>getSelection()?.toString()==='Открытие'),'selection retained')
   await win.keyboard.press('Meta+u')
   await select('Отчёт')
   await win.keyboard.press('Meta+i')
   await select('Вопросы')
   await tool('hiliteColor').click()
   await tool('insertUnorderedList').click()
   await shot('stage-notes-edit')
   await notes.blur()
   await check(notes)
   await select('Вопросы')
   await id('notes-format').click()
   await tool('hiliteColor').click()
   await notes.blur()
   assert.equal(await notes.locator('mark').count(),0,'saved highlight can be removed')
   await win.keyboard.press('Meta+z')
   await check(notes)
   await win.keyboard.press('Meta+z')
   await eventually(async()=>await notes.evaluate(el=>el instanceof HTMLTextAreaElement&&el.value.startsWith('DO NOT SHARE')),'undo notes as one change')
   await win.keyboard.press('Meta+Shift+z')
   await check(notes)
   await select('Отчёт')
   await win.keyboard.insertText('ВРЕМЕННО')
   await notes.press('Escape')
   await check(notes)
   await slides.nth(2).click()
   assert.equal(await notes.inputValue(),'Private second')
   await slides.first().click()
   await check(notes)
   await saveTo(exported)
   await menu('Save as…')
   await saved(exported)
   const savedNotes=JSON.parse(bun(`
    import {parseFigFile} from '@open-pencil/core/io/formats/fig'
    import {slideRows} from '@open-pencil/scene-graph/slides'
    const g=await parseFigFile(await Bun.file(process.argv[1]).arrayBuffer())
    const first=slideRows(g,g.getPages()[0].id).flat()[0]
    console.log(JSON.stringify(first.slide))
   `,exported))
   assert.equal(savedNotes.notes,text)
   assert.deepEqual(savedNotes.notesFormat.marks.map(m=>m.format),[9,2,128])
   console.log('Recorded rich speaker notes',savedNotes.notesFormat)
   copyFileSync(exported,copy)
   await openFile(copy)
   await eventually(async()=>/Speaker/.test(await id('stage-bar').innerText()),'copy active')
   await check(notes)
   await menu('Present with notes')
   const stage=id('slides-presentation')
   await stage.waitFor()
   await eventually(()=>app.windows().some(p=>p.url().includes('/pages/presenter.html#')),'presenter popup')
   speaker=app.windows().find(p=>p.url().includes('/pages/presenter.html#'))
   speaker.setDefaultTimeout(6500)
   await check(speaker.locator('[data-test-id=presenter-notes]'))
   assert(!(await stage.innerText()).includes('PRIVATE'))
   await speaker.screenshot({path:path.join(evidence,'stage-notes-private.png'),animations:'disabled',scale:'css'})
   await speaker.keyboard.press('Escape')
   await stage.waitFor({state:'hidden'})
   await saveTo(publicFile)
   await menu('Export interactive HTML…')
   await saved(publicFile)
   const source=readFileSync(publicFile,'utf8')
   assert(!source.includes('Never share'))
   assert(!source.includes('Вопросы'))
   await saveTo(privateFile)
   await id('deck-share').click()
   await id('html-notes').check()
   await win.locator('[data-deck-export=offline]').click()
   await saved(privateFile)
   assert(readFileSync(privateFile,'utf8').includes('Never share'))
   browser=await chromium.launch({executablePath:process.env.STAGE_TEST_BROWSER,headless:true,args:['--disable-background-networking']})
   page=await browser.newPage({locale:'en-US',viewport:{width:1380,height:840}})
   page.on('pageerror',err=>offlineErrors.push(String(err)))
   await page.route(/^https?:/,route=>{network.push(route.request().url());return route.abort()})
   page.setDefaultTimeout(4500)
   await page.goto(pathToFileURL(privateFile).href)
   await page.keyboard.press('s')
   await check(page.locator('#note'))
   await page.screenshot({path:path.join(evidence,'stage-notes-offline.png')})
   assert.deepEqual(network,[])
   assert.deepEqual(offlineErrors,[])
   assert.deepEqual(errors,[])
   console.log('Formatting, undo + redo, discard, slide change, .deck, presenter and opt-in HTML passed',dir)
 }catch(error) {
   await shot('stage-notes-error').catch(()=>{})
   if(page)await page.screenshot({path:path.join(evidence,'stage-notes-browser-error.png')}).catch(()=>{})
   console.log('Field',await notes.evaluate(el=>el.outerHTML.slice(-1080)).catch(()=>''),offlineErrors,network,dir)
   throw error
 }finally{if(browser)await browser.close();await finish()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
