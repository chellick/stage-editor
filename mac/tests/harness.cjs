'use strict'
const path = require('node:path')
const { mkdirSync, mkdtempSync, writeFileSync } = require('node:fs')
const { _electron: electron } = require('playwright-core')
const root = path.resolve(__dirname,'../..')
process.env.PATH = path.join(root,'.tools/bin')+path.delimiter+process.env.PATH
const tmp = path.join(root,'.work')
const evidence = path.join(root,'evidence')
mkdirSync(tmp,{recursive:true})
mkdirSync(evidence,{recursive:true})

async function launch({profile, locale='en-US', packaged=false, args=[], name='smoke', probe=false}={}) {
  profile ??= mkdtempSync(path.join(tmp,'ui-'))
  const executablePath = probe ? path.join(tmp,'launch-probe/Stage.app/Contents/MacOS/Stage') : packaged ? path.join(root,'release/Stage.app/Contents/MacOS/Stage') : require('electron')
  const eventLog=[], errors=[], network=[]
  const start = Date.now()
  const app = await electron.launch({
    executablePath,
    args:[...packaged?[]:[path.join(root,'mac')], '--user-data-dir='+profile, '--lang='+locale, ...args],
    timeout:45000,env:{...process.env,ELECTRON_DISABLE_SECURITY_WARNINGS:'false'}
  })
  const log = line => {
    eventLog.push(line)
    if (eventLog.length<40) console.log(line.slice(0,320))
  }
  app.context().on('request',req=>{
    if (/^https?:/.test(req.url())) network.push(new URL(req.url()).origin)
  })
  app.context().on('response',resp=>{
    if (resp.status()>=400) log('HTTP '+resp.status()+' '+resp.url())
  })
  function monitor(page) {
    page.on('console',message=>{
      if (['error','warning'].includes(message.type())) log(message.type()+': '+ message.text().slice(0,1400))
    })
    page.on('pageerror',err=>{errors.push(err.stack);log('EXCEPTION '+ err.stack)})
    page.on('requestfailed',req=>log('failed request '+req.url().slice(0,220)+' '+req.failure()?.errorText))
  }
  app.on('window', monitor)
  const win = await app.firstWindow()
  const id = label => win.locator('[data-test-id="'+label+'"]').first()
  const shot = label => win.screenshot({path:path.join(evidence,label+'.png'),animations:'disabled',scale:'css',timeout:10000})
  const menu = async (label) => {
    await app.evaluate(({Menu,BrowserWindow},label)=>{
      function walk(menu) {
        for (const item of menu.items) {
          if (item.label===label||item.id==='action:'+label) { item.click({},BrowserWindow.getAllWindows()[0],{});return true }
          if (item.submenu && walk(item.submenu)) return true
        }
      }
      if (!walk(Menu.getApplicationMenu())) throw Error('Missing menu item '+label)
    },label)
  }
  async function saveTo(dest) {
    await app.evaluate(({dialog},dest)=>{
      dialog.showSaveDialog = async (window,opts)=>{
        globalThis.testSaveCalls ??= []
        globalThis.testSaveCalls.push(opts.defaultPath)
        return dest ? {filePath:dest,canceled:false} : {canceled:true}
      }
    },dest)
  }
  async function openFile(file) {
    await app.evaluate(({dialog},file)=>{
      dialog.showOpenDialog = async ()=>({canceled:false,filePaths:[file]})
    },file)
    await menu('Open…')
  }
  const finish = async () => {
    const report={elapsed:Date.now()-start,errors,network:[...new Set(network)],eventLog}
    writeFileSync(path.join(tmp,name+'-runtime.json'), JSON.stringify(report,null,2))
    console.log('Elapsed',report.elapsed,'errors',errors.length,'external origins',report.network)
    await app.evaluate(({BrowserWindow})=>{for(const win of BrowserWindow.getAllWindows()) win.destroy()}).catch(()=>{})
    await app.close().catch(()=>{})
  }
  return {app,win,profile,id,start,menu,errors,network,shot,saveTo,openFile,finish}
}
module.exports={launch,root,tmp,evidence}
