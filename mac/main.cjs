'use strict'
const path = require('node:path')
const fs = require('node:fs/promises')
const {
  app, BrowserWindow, dialog, ipcMain, nativeTheme, protocol, screen, session, shell
} = require('electron')
const { createFiles, isDocument } = require('./files.cjs')
const { installMenu, syncThemeMenu } = require('./menus.cjs')
const {language,tr}=require('./locale.cjs')
const {bindSpelling}=require('./spelling.cjs')
const {bindVision}=require('./vision.cjs')
const {bindGPT}=require('./gpt.cjs')
const {bindDock}=require('./dock.cjs')
const {bindMCP}=require('./mcp.cjs')
const {bindAssistant}=require('./assistant.cjs')
const {fontLibrary}=require('./font-library.cjs')
const fontPack=fontLibrary(app.isPackaged?path.join(process.resourcesPath,'Fonts'):path.join(__dirname,'..','.work/gf/packed'))
const { bindEditing } = require('./editing/index.cjs')
const { bindAudience } = require('./audience/index.cjs')
const { panelURL, pluginPage } = require('./panel.cjs')

app.setName('Stage')
app.enableSandbox()
if (!app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Stage Slides'))
}
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-features', 'MediaRouter,OptimizationHints')
protocol.registerSchemesAsPrivileged([{
  scheme: 'stage',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true }
}])

const root = app.isPackaged ? path.join(__dirname, 'site') : path.resolve(__dirname, '../engine/dist')
const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.wasm':'application/wasm', '.json':'application/json',
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.ico':'image/x-icon', '.webp':'image/webp',
  '.avif':'image/avif', '.woff2':'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf', '.otf':'font/otf',
  '.mp4':'video/mp4', '.webm':'video/webm', '.gif':'image/gif', '.txt':'text/plain; charset=utf-8'
}
const policy = [
  "default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
  "script-src 'self' 'wasm-unsafe-eval' blob:", "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'", "font-src 'self' data: blob:",
  "img-src 'self' blob: data:", "media-src 'self' blob: data:", "frame-src 'self' blob: stage://plugin",
  "connect-src 'self' data: blob: https://api.fontsource.org https://cdn.jsdelivr.net https://fonts.gstatic.com https://fonts.googleapis.com"
].join('; ')
const origin = 'stage://app'
function local(url) {
  try {
    const target = new URL(url)
    return target.protocol === 'stage:' && target.host === 'app' && !target.username && !target.password
  } catch { return false }
}
async function resource(request) {
  if (request.url === panelURL && request.method === 'GET') return pluginPage()
  if (!local(request.url) || !['HEAD','GET'].includes(request.method)) return new Response(null, {status:403})
  let route
  try { route = decodeURIComponent(new URL(request.url).pathname) }
  catch { return new Response(null, {status:400}) }
  if (route.startsWith('/stage-fonts/')) return fontPack.route(route,request.method)
  if (route === '/') route = '/index.html'
  const file = path.resolve(root, '.' + route)
  if (!file.startsWith(root + path.sep) || file.includes('\0')) return new Response(null, {status:403})
  try {
    const ext = path.extname(file)
    const headers = {
      'Content-Type': types[ext] || 'application/octet-stream',
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'no-referrer',
      'Cache-Control':route.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache'
    }
    if (ext === '.html') headers['Content-Security-Policy'] = policy
    const bytes = await fs.readFile(file)
    headers['Content-Length'] = String(bytes.length)
    return new Response(request.method === 'HEAD' ? null : bytes, {headers})
  } catch {
    return new Response(null, {status:404})
  }
}

const pending = []
let main, ready = false, files, promptPending = false, closing = false
function send(type, value) {
  if (!ready || main?.isDestroyed()) { pending.push([type, value]); return }
  if (type === 'path') {
    files.read(value).then(data => send('file', data)).catch(e => {
      if (main && !main.isDestroyed()) dialog.showMessageBox(main, {type:'warning', message:tr('Unable to open the document'), detail:e.message})
    })
  } else main.webContents.send('stage:' + type, value)
}
function dispatch(id) {
  if (main?.isDestroyed()) return
  main?.focus()
  send('command', id)
}
function openDocument(event, file) {
  event?.preventDefault()
  if (!isDocument(file)) return
  if (main?.isMinimized()) main.restore()
  main?.focus()
  send('path', file)
}
app.on('open-file', openDocument)
function openArguments(argv) {
  for (const arg of argv.slice(app.isPackaged ? 1 : 2)) {
    if (!arg.startsWith('-') && isDocument(arg)) openDocument(null, path.resolve(arg))
  }
}

function trusted(event) {
  return main && !main.isDestroyed() && event.sender === main.webContents &&
    event.senderFrame === main.webContents.mainFrame && local(event.senderFrame.url) &&
    new URL(event.senderFrame.url).pathname === '/'
}
function bind(id, method) {
  ipcMain.handle('stage:' + id, (event, ...args) => {
    if (!trusted(event)) throw Error('This action belongs to the editor.')
    return method(...args)
  })
}
// A document can supply link text, but cannot open a URL by itself. Show the real
// destination in a native sheet. Only the editor's top frame may request this.
let askingLink = false
async function confirmLink(value) {
  if (typeof value !== 'string' || value.length > 8192 || askingLink) return false
  const target = URL.parse(value)
  if (!target || target.username || target.password || !['https:', 'http:', 'mailto:', 'tel:'].includes(target.protocol)) return false
  if (target.protocol === 'tel:' && !/^tel:[+0-9().-]+$/.test(target.href)) return false
  if (target.protocol === 'mailto:' && /%0[ad]/i.test(target.href)) return false
  askingLink = true
  try {
    const ru = language()==='ru'
    const {response} = await dialog.showMessageBox(main, {
      type:'question', message:ru?'Открыть ссылку во внешнем приложении?':'Open this link outside Stage?',
      detail:target.href, buttons:ru?['Отмена','Открыть']:['Cancel','Open'],cancelId:0,defaultId:0
    })
    if (response !== 1) return false
    await shell.openExternal(target.href)
    return true
  } finally { askingLink = false }
}
bind('link', confirmLink)
const background=()=>nativeTheme.shouldUseDarkColors?'#1e1e1e':'#f5f5f5'
ipcMain.on('stage:appearance',(event,mode)=>{
  if(!trusted(event)||!['auto','light','dark'].includes(mode))return
  const source=mode==='auto'?'system':mode
  if(nativeTheme.themeSource!==source)nativeTheme.themeSource=source
  syncThemeMenu(mode)
  main.setBackgroundColor(background())
})
nativeTheme.on('updated',()=>{
  if(main&&!main.isDestroyed())main.setBackgroundColor(background())
})
ipcMain.on('stage:menus',(event,locale,groups,design)=>{
  if(trusted(event))installMenu(dispatch,locale,groups,design===true)
})
ipcMain.on('stage:ready', event => {
  if (!trusted(event)) return
  ready = true
  for (const entry of pending.splice(0)) send(...entry)
})
ipcMain.on('stage:approve-exit', (event, ok) => {
  if (!trusted(event) || !promptPending) return
  promptPending = false
  if (ok === true) {
    closing = true
    app.quit()
  }
})
function secureContents(contents) {
  contents.on('will-navigate', (event,url) => {
    if (main?.webContents !== contents && local(url) && new URL(url).pathname === '/pages/presenter.html') return
    event.preventDefault()
  })
  contents.on('will-frame-navigate', event => {
    if (!event.isMainFrame && event.url !== panelURL && event.url !== 'about:blank') event.preventDefault()
  })
  contents.on('will-attach-webview', event => event.preventDefault())
  contents.setWindowOpenHandler(({url, referrer}) => {
    const target = URL.parse(url)
    if (target && local(url) && target.pathname === '/pages/presenter.html' && contents === main?.webContents) {
      return {
        action:'allow',
        overrideBrowserWindowOptions:{
          parent:main, title:tr('Stage — Presenter'), width:1100, height:720,
          backgroundColor:'#161616', minWidth:500, minHeight:380, titleBarStyle:'default',
          webPreferences:{sandbox:true, nodeIntegration:false, contextIsolation:true, backgroundThrottling:false, preload:undefined}
        }
      }
    }
    if (target && local(referrer?.url) && ['https:','http:'].includes(target.protocol)) {
      void confirmLink(target.href).catch(() => {})
    }
    return {action:'deny'}
  })
}
app.on('web-contents-created', (_, contents) => secureContents(contents))
function configureSession() {
  const grant = (contents, permission, requesting) => {
    if (!contents || !local(contents.getURL()) || !local(requesting)) return false
    if (permission === 'local-fonts') return contents === main?.webContents
    if (['clipboard-read','deprecated-sync-clipboard-read'].includes(permission)) return contents.isFocused()
    return ['clipboard-sanitized-write','fullscreen','screen-wake-lock','persistent-storage'].includes(permission)
  }
  const ses = session.defaultSession
  ses.setPermissionCheckHandler(grant)
  ses.setPermissionRequestHandler((contents, permission, reply, details) => {
    reply(details.isMainFrame !== false && grant(contents, permission, details.requestingUrl ?? contents.getURL()))
  })
}
function launch() {
  const area = screen.getPrimaryDisplay().workAreaSize
  main = new BrowserWindow({
    title:'Stage', width:Math.min(1600,area.width), height:Math.min(1024,area.height),
    minWidth:730, minHeight:540, center:true, backgroundColor:background(), show:false,
    titleBarStyle:'hiddenInset', trafficLightPosition:{x:14,y:12},
    webPreferences:{
      preload:path.join(__dirname,'preload.cjs'), sandbox:true, contextIsolation:true,
      nodeIntegration:false, webSecurity:true, spellcheck:false,
      backgroundThrottling:false, webviewTag:false, navigateOnDragDrop:false,
      disableHtmlFullscreenWindowResize:true, autoplayPolicy:'no-user-gesture-required'
    }
  })
  installMenu(dispatch)
  files = createFiles(main, bind)
  bindAudience(main, bind)
  bindEditing(main, bind)
  bindAssistant(main,bind)
  bindGPT(main,bind)
  bindDock(main,bind,root)
  bindMCP(main,bind)
  bindVision(main,bind)
  bindSpelling(main,bind)
  main.once('ready-to-show', () => main.show())
  // A slide show is temporary. Do not start a Space transition or move the speaker
  // window away from the editor when toggling it rapidly during rehearsal.
  let slideFullscreen = false
  main.webContents.on('enter-html-full-screen', () => {
    if (main.isFullScreen() || main.isSimpleFullScreen() || slideFullscreen) return
    slideFullscreen = true
    main.setSimpleFullScreen(true)
  })
  main.webContents.on('leave-html-full-screen', () => {
    if (slideFullscreen && main.isSimpleFullScreen()) main.setSimpleFullScreen(false)
    slideFullscreen = false
  })
  main.on('enter-full-screen', () => send('fullscreen',true))
  main.on('leave-full-screen', () => send('fullscreen',false))
  main.on('close', event => {
    if (closing || !ready || main.webContents.isCrashed()) return
    event.preventDefault()
    if (!promptPending) {
      promptPending = true
      send('exit')
    }
  })
  main.webContents.on('render-process-gone', (_, details) => {
    if (closing || details.reason === 'clean-exit') return
    ready = false
    promptPending = false
    void dialog.showMessageBox(main, {
      type:'error', message:tr('The editor stopped responding.'), detail:tr('Reopen the editor to check local recovery copies.'),
      buttons:[tr('Reopen'),tr('Close')], defaultId:0
    }).then(({response}) => { if (response === 0) main.reload(); else main.close() })
  })
  const start = pending.length ? '' : '?new=slides'
  main.loadURL(origin + '/' + start).catch(e => dialog.showErrorBox(tr('Unable to start Stage'),e.message))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  openArguments(process.argv)
  app.on('second-instance', (_, argv) => { openArguments(argv); main?.focus() })
  app.on('window-all-closed', () => app.quit())
  app.on('activate', () => { if (main && !main.isDestroyed()) main.show() })
  app.whenReady().then(() => {
    protocol.handle('stage', resource)
    configureSession()
    app.setAboutPanelOptions({
      applicationName:'Stage', applicationVersion:app.getVersion(),
      copyright:'Independent presentation editor for macOS. Based on OpenPencil (MIT).'
    })
    launch()
  })
}
