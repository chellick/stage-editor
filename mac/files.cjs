'use strict'
const {tr}=require('./locale.cjs')
const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { app, dialog, shell } = require('electron')
const formats = new Set(['deck', 'fig', 'jam', 'sketch', 'pen', 'pix', 'drawio', 'dio', 'svg', 'md', 'html', 'pptx'])
const ext = file => path.extname(file).toLowerCase().slice(1)
const isDocument = file => typeof file === 'string' && formats.has(ext(file))
// Match user-chosen versions after the file falls off Recents. This is not a read/write capability.
const historyKey = file => createHash('sha256').update(file).digest('hex')
const manifest = () => path.join(app.getPath('userData'), 'stage-recents.json')

function createFiles(window, bind) {
  // Retain write capabilities only for paths explicitly chosen in a Save dialog, only
  // for this window's lifetime. Opening the user's original always starts on a copy.
  const targets = new Map(), pending = new Map(), reads = new Map()
  let recents = []
  const loaded = fs.readFile(manifest(), 'utf8').then(json => {
    const raw = JSON.parse(json)
    if (Array.isArray(raw)) recents = raw.filter(r => r && typeof r.id === 'string' && isDocument(r.file) && path.isAbsolute(r.file)).slice(0, 120)
  }).catch(() => {})
  let updates = loaded
  function persist(){
    const snapshot=JSON.stringify(recents)
    updates=updates.then(async()=>{
      const next=manifest()+'.tmp'
      await fs.writeFile(next,snapshot,{mode:0o600})
      await fs.rename(next,manifest())
    }).catch(()=>{})
    return updates
  }
  async function remember(file) {
    if (!isDocument(file)) return
    await loaded
    const prior=recents.find(r=>r.file===file)
    const next={file,id:prior?.id??randomUUID(),starred:!!prior?.starred,lastOpen:Date.now()}
    const others=recents.filter(r=>r.file!==file)
    const kept=new Set(others.filter(r=>r.starred).slice(0,72))
    recents=[next,...others.filter((r,i)=>i<47||kept.has(r))]
    app.addRecentDocument(file)
    await persist()
  }
  // Return a capability for one sequential read. This avoids copying an entire
  // movie deck through Electron IPC and its isolated-world bridge in one go.
  async function releaseRead(id){
    const job=reads.get(id)
    if(!job)return
    reads.delete(id)
    clearTimeout(job.timer)
    await job.handle?.close().catch(()=>{})
  }
  function renew(id,job){
    clearTimeout(job.timer)
    job.timer=setTimeout(()=>void releaseRead(id),5*60*1000)
    job.timer.unref()
  }
  async function read(file) {
    if (!isDocument(file) || !path.isAbsolute(file)) throw Error(tr('Unsupported document.'))
    const stat = await fs.stat(file)
    if (!stat.isFile() || stat.size > 1024 ** 3) throw Error(tr('Select a file up to 1 GB.'))
    const ticket=randomUUID()
    const job={file,stat,offset:0,busy:false}
    reads.set(ticket,job)
    renew(ticket,job)
    return { name:path.basename(file), historyKey:historyKey(file), modified:stat.mtimeMs, size:stat.size, ticket }
  }
  function checkSnapshot(job,stat){
    for(const key of ['dev','ino','size','mtimeMs','ctimeMs']){
      if(stat[key]!==job.stat[key])throw Error(tr('The file changed on disk while opening it. Try opening the file again.'))
    }
  }
  bind('read-next',async id=>{
    const job=reads.get(id)
    if(!job||job.busy)throw Error(tr('This read has expired. Open the document again.'))
    job.busy=true
    try{
      if(!job.handle){
        job.handle=await fs.open(job.file,'r')
        checkSnapshot(job,await job.handle.stat())
      }
      const bytes=new Uint8Array(Math.min(job.stat.size-job.offset,4*1024*1024))
      let used=0
      while(used<bytes.length){
        const {bytesRead}=await job.handle.read(bytes,used,bytes.length-used,job.offset+used)
        if(!bytesRead)throw Error(tr('Could not read the entire document.'))
        used+=bytesRead
      }
      job.offset+=used
      if(job.offset===job.stat.size){
        checkSnapshot(job,await job.handle.stat())
        await releaseRead(id)
        await remember(job.file)
      }else renew(id,job)
      return bytes
    }catch(error){await releaseRead(id);throw error}
    finally{job.busy=false}
  })
  bind('read-cancel',releaseRead)
  bind('recent', async () => {
    await loaded
    return recents.map(({id,file,starred,lastOpen})=>({
      id, name:path.basename(file), folder:path.basename(path.dirname(file)),
      key:historyKey(file),starred:!!starred,lastOpen:lastOpen||0
    }))
  })
  bind('recent-action',async (id,action)=>{
    await loaded
    const recent=recents.find(item=>item.id===id)
    if(!recent)throw Error(tr('File is no longer in Open Recent.'))
    if(action==='reveal'){shell.showItemInFolder(recent.file);return}
    if(action==='forget')recents=recents.filter(item=>item!==recent)
    else if(action==='star'||action==='unstar')recent.starred=action==='star'
    else throw Error(tr('Unsupported action.'))
    await persist()
  })
  bind('open-recent', async id => {
    await loaded
    const recent = recents.find(r => r.id === id)
    if (!recent) throw Error(tr('File is no longer in Open Recent.'))
    return read(recent.file)
  })
  bind('open', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title:tr('Open a local copy'), properties:['openFile','multiSelections'],
      filters:[{ name:tr('Presentations and designs'), extensions:[...formats] }]
    })
    if (canceled) return []
    return Promise.all(filePaths.map(read))
  })
  bind('choose', async opts => {
    const name = path.basename(String(opts?.name || 'Untitled.deck')).replaceAll(':','-')
    const extension = ext(name)
    if (!/^[a-z0-9]{1,10}$/.test(extension)) throw Error(tr('Choose a file type.'))
    const result = await dialog.showSaveDialog(window, {
      defaultPath:name, nameFieldLabel:'Save As:', showsTagField:true,
      filters:[{name:extension.toUpperCase(), extensions:[extension]}]
    })
    if (result.canceled || !result.filePath) return null
    const file = result.filePath
    const info = await fs.lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e })
    if (info && !info.isFile()) throw Error(tr('Choose a regular file, not a link or folder.'))
    const id = randomUUID()
    targets.set(id, { file, stamp:info?.mtimeMs, size:info?.size })
    return { id, historyKey:historyKey(file), name:path.basename(file) }
  })
  function target(id) {
    const picked = targets.get(id)
    if (!picked) throw Error(tr('Please use Save As to choose the file again.'))
    return picked
  }
  bind('info', async id => {
    const { file } = target(id)
    const stat = await fs.stat(file)
    return { name:path.basename(file), modified:stat.mtimeMs, size:stat.size }
  })
  bind('read', async id => {
    const { file } = target(id)
    return read(file)
  })
  bind('begin', async id => {
    const dst = target(id)
    const tx = randomUUID()
    const temp = path.join(path.dirname(dst.file), '.'+tx+'.stage-partial')
    const handle = await fs.open(temp, 'wx', 0o600)
    pending.set(tx, { dst, temp, handle })
    return tx
  })
  bind('chunk', async (tx, data) => {
    const stream = pending.get(tx)
    if (!stream || !(data instanceof Uint8Array) || data.byteLength > 8 * 1024 ** 2) throw Error(tr('Invalid save chunk.'))
    await stream.handle.writeFile(data)
  })
  async function end(tx, commit) {
    const stream = pending.get(tx)
    if (!stream) return
    pending.delete(tx)
    const {dst, temp, handle} = stream
    try {
      if (commit) await handle.sync()
      await handle.close()
      if (!commit) return
      const prior = await fs.lstat(dst.file).catch(e => { if (e.code !== 'ENOENT') throw e })
      if (prior?.mtimeMs !== dst.stamp || prior?.size !== dst.size || (prior && !prior.isFile())) {
        throw Error(tr('This file changed on disk. Save As to keep both copies.'))
      }
      if (prior) await fs.chmod(temp, prior.mode & 0o777)
      await fs.rename(temp,dst.file)
      const now = await fs.stat(dst.file)
      dst.stamp = now.mtimeMs
      dst.size = now.size
      if (['deck','fig','jam'].includes(ext(dst.file))) await remember(dst.file)
    } finally {
      await handle.close().catch(() => {})
      await fs.unlink(temp).catch(() => {})
    }
  }
  bind('end', end)
  function releaseFiles(){
    for(const id of reads.keys())void releaseRead(id)
    for (const id of pending.keys()) void end(id,false)
    targets.clear()
  }
  window.webContents.on('render-process-gone',releaseFiles)
  window.webContents.once('destroyed',releaseFiles)
  return { read }
}
module.exports = { createFiles, isDocument }
