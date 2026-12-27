const assert = require('node:assert/strict')
const {launch}=require('./harness.cjs')
async function run() {
  const {app,win,id,start,errors,shot,menu,finish} = await launch({packaged:process.argv.includes('--release')})
  try {
    await id('deck-tools').waitFor({timeout:15000})
    const info = await win.evaluate(async()=>{
      const fonts = await window.queryLocalFonts?.().then(list => [...new Set(list.map(font=>font.family))].length).catch(e=>e.message)
      return {
        ua:navigator.language,url:location.href,host:!!window.stageHost,
        node:typeof window.require,secure:isSecureContext,
        platform:navigator.platform, fontFamilies:fonts, origin:location.origin,
        gl:document.createElement('canvas').getContext('webgl2')!==null,
        renderer:document.querySelectorAll('canvas').length
      }
    })
    console.log('Ready in',Date.now()-start,info)
    await win.waitForTimeout(600)
    await shot('stage-initial')
    assert(info.host && info.secure && info.node==='undefined')
    assert(info.gl)
    await menu('New blank slide')
    await win.waitForTimeout(350)
    await shot('stage-first')
    app.on('window',w=>console.log('secondary',w.url()))
    await app.evaluate(({app,BrowserWindow})=>{globalThis.testPopups=[]
      app.on('browser-window-created',(_,win)=>{
        globalThis.testPopups.push('created')
        win.on('closed',()=>globalThis.testPopups.push('closed'))
        win.webContents.on('did-finish-load',()=>globalThis.testPopups.push(win.webContents.getURL()))
      })
    })
    await win.evaluate(()=>{window.stageHost.onCommand(command=>console.log('command',command));const open=window.open;window.open=(...args)=>{console.log('opened',args[0]);return open(...args)}})
    win.on('console',m=>{if(m.type()==='log') console.log(m.text().slice(0,200))})
    await menu('Present with notes')
    await win.waitForTimeout(2500)
    console.log('window events',await app.evaluate(({BrowserWindow})=>[globalThis.testPopups, BrowserWindow.getAllWindows().map(w=>[w.webContents.getURL(),w.isVisible(),w.webContents.isLoading()])]))
    console.log('Presenter windows',app.windows().map(page=>page.url()))
    assert.equal(app.windows().length,2)
    assert.equal(errors.length,0)
  } catch(e) {
    await shot('stage-error').catch(()=>{})
    console.log('Page',win.url(),(await win.locator('body').innerText()).slice(0,700))
    throw e
  } finally { await finish() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
