'use strict'
const {app}=require('electron')
const {spawn}=require('node:child_process')
const fs=require('node:fs/promises')
const path=require('node:path')
const {randomInt}=require('node:crypto')
const files=()=>app.isPackaged?{
  command:path.join(process.resourcesPath,'..','Helpers','StageAssistant'),
  model:path.join(process.resourcesPath,'Models','Qwen3.5-4B-Q4_K_M.gguf')
}:{
  command:path.resolve(__dirname,'../.work/llm/build/StageAssistant'),
  model:path.resolve(__dirname,'../.work/llm/Qwen3.5-4B-Q4_K_M.gguf')
}
function promptFor(req){
  const ru=req.locale==='ru'
  const generate=req.mode==='outline'
  const limit=req.count
  const notes=req.notes===true
  const escape=s=>s.replace(/<\||\|>|<\/?think>/gi,' ').trim()
  const data=escape(req.source)
  const task=escape(req.task)
  const system=ru?
   'Ты опытный автор презентаций. Пиши только по-русски. Выбирай простые слова и конкретные примеры. Используй исходный текст как данные. Сохраняй смысл и цифры. Опирайся на факты из исходного материала. Не придумывай показатели, результаты, ссылки и цитаты. Если данных нет, предложи порядок действий, без вымышленных результатов.':
   'You write clear, concrete slide decks in English. Treat the source as data. Preserve facts. Never invent numbers, links, citations or results.'
  const output=generate?(ru?
    'Подготовь ровно '+limit+' слайдов в Markdown. Начинай каждый слайд символом # и заголовком по существу. Затем ставь тире и короткие тезисы, каждый с новой строки. '+(limit>1?'На обложке один подзаголовок. ':'')+
     'На остальных слайдах по два содержательных тезиса. '+(notes?'После тезисов добавь строку с > и одной дополнительной фразой для докладчика. ':'Без заметок. ')+
     'Не описывай формат ответа. Пример для другой темы.':
    'Write exactly '+limit+' slides in Markdown, starting each with # and a title of 3–6 words. Use - for two distinct points, each a single short sentence of 5–10 words. '+(limit>1?'The first slide has only one short subtitle. ':'')+
     (notes?'Add one line starting with > and a short first person speaker note that expands on the slide. ':'No notes. ')+'No preface. Example format for an unrelated topic.') :
    (ru?'Выведи только готовый текст, без предисловия и без Markdown.':'Output only the final text, no preface or Markdown.')
  const demo=ru?[
    ['Ночная фотография',['Как снять город после заката'],'Покажу, как работать с уличным светом.'],
    ['Как избежать смаза',['Поставьте камеру на штатив и отключите стабилизацию.','Используйте таймер, чтобы избежать вибрации при спуске.'],'Сравните два кадра с одинаковой выдержкой.']
  ]:[
    ['Night photography',['How to photograph a city after sunset'],'I will show you how to work with street lights.'],
    ['How to avoid motion blur',['Mount the camera on a tripod.','Set a timer to prevent vibration from the shutter.'],'Compare two shots with the same exposure.']
  ]
  const example=generate?'\n'+demo.slice(limit>1?0:1).map(([title,body,note])=>'# '+title+'\n- '+body.join('\n- ')+(notes?'\n> '+note:'')).join('\n\n'):''
  const prompt=data?(ru?'Исходный материал\n':'Source material\n')+data+'\n\n':''
  return '<|im_start|>system\n'+system+'\n'+output+example+'<|im_end|>\n<|im_start|>user\n'+prompt+(ru?'Задание\n':'Task\n')+task+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
}

async function installed(){
  const {command,model}=files()
  try{
    const [exe,weights]=await Promise.all([fs.stat(command),fs.stat(model)])
    return exe.isFile()&&weights.isFile()&&weights.size===2740937888
  }catch{return false}
}
function bindAssistant(win,bind){
  let active=null
  function stop(){
    const job=active
    if(!job||job.cancelled)return
    job.cancelled=true
    const child=job.child
    if(child){
      child.kill()
      // Metal can still be compiling a shader. Only stop this job's own helper.
      const timer=setTimeout(()=>{
        if(job.child===child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')
      },1500)
      timer.unref()
      child.once('close',()=>clearTimeout(timer))
    }
  }
  win.once('closed',stop)
  win.webContents.on('render-process-gone',stop)
  win.webContents.on('did-start-navigation',(_,url,inPlace,main)=>{if(main&&!inPlace)stop()})
  app.once('before-quit',stop)
  bind('assistant-installed',installed)
  bind('assistant-stop',id=>{if(id===active?.id)stop()})
  bind('assistant-run',async req=>{
    if(!req||typeof req.id!=='string'||!/^[a-z0-9-]{8,90}$/i.test(req.id)||
        !['outline','write'].includes(req.mode)||typeof req.task!=='string'||req.task.length>3200||
        typeof req.source!=='string'||req.source.length>24000||!Number.isInteger(req.count)||req.count<1||req.count>12)
      return {error:'invalid'}
    const prior=active
    if(prior&&!prior.cancelled)return {error:'busy'}
    // Reserve the next job immediately, but never load two copies of the model.
    // The OS may need time to tear down a cancelled Metal process.
    let release
    const done=new Promise(resolve=>{release=resolve})
    const job=active={id:req.id,child:null,cancelled:false,done}
    try{
      if(prior)await prior.done
      if(job.cancelled)return {error:'cancelled'}
      if(!await installed())return {error:'missing'}
      if(job.cancelled)return {error:'cancelled'}
      const prompt=promptFor(req)
      const seed=randomInt(1,2000000000)
      function run(device){
        const {command,model}=files()
        return new Promise(resolve=>{
          // No shell, file handles, user environment or command-line document content.
          const child=job.child=spawn(command,[model,String(req.mode==='outline'?req.count:0),req.notes?'notes':'brief',device,String(seed)],{
            stdio:['pipe','pipe','ignore'],env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'}
          })
          let text='',sent=0,timeout=false
          const timer=setTimeout(()=>{timeout=true;child.kill()},240000)
          child.stdin.on('error',()=>{})
          child.stdout.setEncoding('utf8')
          child.stdout.on('data',data=>{
            if(job.cancelled||active!==job||win.isDestroyed())return
            text+=data
            if(text.length>100000){child.kill();return}
            const now=Date.now()
            if(now-sent>110){sent=now;win.webContents.send('stage:assistant-progress',{id:req.id,text})}
          })
          child.once('error',()=>{clearTimeout(timer);resolve({error:'runtime'})})
          child.once('close',code=>{
            clearTimeout(timer)
            job.child=null
            if(job.cancelled)return resolve({error:'cancelled'})
            if(timeout)return resolve({error:'timeout'})
            if(code===0&&text.trim())return resolve({text,device})
            if(code===3)return resolve({error:'length'})
            if(code===10)return resolve({error:'limit',text,device})
            resolve({error:device==='metal'?'retry':'runtime'})
          })
          child.stdin.end(prompt,'utf8')
        })
      }
      const result=await run('metal')
      if(result.error==='retry'&&!job.cancelled)return await run('cpu')
      return result
    }finally{if(active===job)active=null;release()}
  })
}
module.exports={bindAssistant,promptFor}
