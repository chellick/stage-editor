'use strict'
const {networks,startRoom}=require('./server.cjs')
const {randomUUID}=require('node:crypto')

function bindAudience(main,bind) {
  const loopbackOnly=process.argv.includes('--audience-loopback-only')
  let current
  function send(message) {
    if(!main.isDestroyed()&&!main.webContents.isDestroyed()&&!main.webContents.isCrashed())
      main.webContents.send('stage:audience',message)
  }
  function stop(){current?.room.close()}
  bind('audience-networks',()=>networks(loopbackOnly))
  bind('audience-start',async address=>{
    if(current)throw Error('An audience session is already running')
    const id=randomUUID()
    const room=startRoom({address,loopbackOnly,
      onVote:vote=>send({id,type:'vote',...vote}),
      onCount:(count,active)=>send({id,type:'count',count,active}),
      onInteraction:event=>send({id,...event}),
      onStop:()=>{
        if(id===current?.id)current=undefined
        send({id,type:'stop'})
      }
    })
    current={id,room}
    const url=await room.ready
    return {id,url}
  })
  bind('audience-frame',(id,view,image)=>{
    if(!current||id!==current.id)throw Error('Audience session ended')
    current.room.publish(view,image)
  })
  bind('audience-pulse',id=>{if(id===current?.id)current?.room.pulse()})
  bind('audience-stop',id=>{if(id===current?.id)stop()})
  main.once('closed',stop)
  main.webContents.on('render-process-gone',stop)
  main.webContents.on('did-start-navigation',(_,url,inPlace,mainFrame)=>{
    if(mainFrame&&!inPlace)stop()
  })
  main.webContents.once('destroyed',stop)
}
module.exports={bindAudience}
