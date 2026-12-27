'use strict'
const {app,dialog,nativeImage}=require('electron')
const fs=require('node:fs')
const path=require('node:path')
const colors=['orange','blue','violet','green','pink','graphite']

function bindDock(win,bind,root) {
  const prefs=path.join(app.getPath('userData'),'dock-icon.json')
  let current={name:'orange'}
  function display(icon,persist) {
    const image=icon.name==='custom' && typeof icon.png==='string'
      ?nativeImage.createFromBuffer(Buffer.from(icon.png,'base64'))
      :colors.includes(icon.name)?nativeImage.createFromPath(path.join(root,'stage-icons',icon.name+'.png')):null
    if(!image||image.isEmpty())throw Error('Invalid icon')
    if(persist){
      fs.writeFileSync(prefs+'.tmp',JSON.stringify(icon),{mode:0o600})
      fs.renameSync(prefs+'.tmp',prefs)
    }
    app.dock.setIcon(image)
    current={name:icon.name,preview:icon.name==='custom'?image.resize({width:128}).toDataURL():undefined}
  }
  if(fs.existsSync(prefs)){
    try{display(JSON.parse(fs.readFileSync(prefs,'utf8')),false)}
    catch{console.warn('Stage could not load the saved Dock icon.')}
  }
  bind('dock-current',()=>current)
  bind('dock-set',async name=>{
    if(name==='custom'){
      const {filePaths,canceled}=await dialog.showOpenDialog(win,{
        properties:['openFile'],filters:[{name:'PNG, JPEG',extensions:['png','jpg','jpeg']}]
      })
      if(canceled||!filePaths[0])return current
      const file=filePaths[0]
      const stat=await fs.promises.stat(file)
      if(!stat.isFile()||stat.size>8*1024*1024)throw Error('Invalid image size')
      const data=await fs.promises.readFile(file)
      const image=nativeImage.createFromBuffer(data)
      if(image.isEmpty())throw Error('Invalid image')
      const {width,height}=image.getSize()
      const side=Math.min(width,height)
      const square=image.crop({x:Math.floor((width-side)/2),y:Math.floor((height-side)/2),width:side,height:side})
      display({name,png:square.resize({width:Math.min(side,1024),quality:'best'}).toPNG().toString('base64')},true)
    }else if(colors.includes(name))display({name},true)
    else throw Error('Unknown icon')
    return current
  })
}
module.exports={bindDock}
