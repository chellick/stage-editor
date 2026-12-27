'use strict'
const path=require('node:path')
if(process.versions.electron){
 const {app,BrowserWindow,session}=require('electron')
 app.whenReady().then(async()=>{
   session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,done)=>done({cancel:true}))
   const view=new BrowserWindow({width:1180,height:820,show:false,webPreferences:{
     contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false
   }})
   view.webContents.setWindowOpenHandler(()=>({action:'deny'}))
   view.webContents.on('will-navigate',e=>e.preventDefault())
   await view.loadFile(path.resolve(__dirname,'../../release/TeX.html'))
 })
}else{
 const fs=require('node:fs')
 const {tmp,evidence}=require('./harness.cjs')
 const {_electron}=require('playwright-core')
 const assert=require('node:assert/strict')
 async function run(){
   const profile=fs.mkdtempSync(path.join(tmp,'tex-web-'))
   const app=await _electron.launch({executablePath:require('electron'),args:[__filename,'--user-data-dir='+profile]})
   try {
     const errors=[],network=[]
     const page=await app.firstWindow()
     page.on('pageerror',err=>errors.push(err.message))
     page.on('request',req=>{if(/^https?:/.test(req.url()))network.push(req.url())})
     page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(-160))})
     page.setDefaultTimeout(5400)
     const ready=async()=>page.waitForFunction(()=>!document.getElementById('save').disabled&&document.getElementById('image').naturalWidth>0)
     await ready()
     await page.screenshot({path:path.join(evidence,'tex-web.png'),scale:'css'})
     await page.locator('#examples').selectOption('texMatrix')
     await ready()
     await page.locator('#code').fill('\\frac{1}{')
     await page.waitForFunction(()=>document.getElementById('status').textContent.length>0)
     assert(await page.locator('#save').isDisabled())
     await page.locator('#examples').selectOption('texStats')
     await ready()
     const svgPath=path.join(profile,'formula.svg')
     await app.evaluate(({session},file)=>session.defaultSession.once('will-download',(_,item)=>item.setSavePath(file)),svgPath)
     await page.locator('#save').click()
     for(let i=0;i<60&&!fs.statSync(svgPath,{throwIfNoEntry:false})?.size;i++)await page.waitForTimeout(70)
     const data=fs.readFileSync(svgPath,'utf8')
     assert(data.includes('<path')&&!data.includes('<text'))
     await page.locator('#style').selectOption('inline')
     await ready()
     await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(390,760))
     await page.waitForTimeout(140)
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
     await page.screenshot({path:path.join(tmp,'tex-mobile.png'),scale:'css'})
     assert.deepEqual(network,[])
     assert.deepEqual(errors,[])
     console.log('PASS independent browser editor, preview, matrix, incomplete TeX, Cyrillic, inline, narrow layout, no network')
   } finally {await app.close()}
 }
 run().catch(error=>{console.error(error);process.exitCode=1})
}
