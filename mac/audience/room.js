'use strict'
const ru=navigator.language.toLowerCase().startsWith('ru')
const t=ru?{
  guest:'Зритель',reactions:['Нравится','Аплодисменты','Супер','Смешно','Удивительно','Непонятно'],
  blocked:'Доступ закрыт',blockedText:'Ведущий ограничил доступ для этого браузера.',
  ask:'Задать вопрос',review:'Ведущий решит, публиковать ли вопрос.',send:'Отправить',
  accepted:'Отправлено на проверку',limit:'Подождите немного перед следующей отправкой.',featured:'Вопрос из зала',
  live:'В эфире',paused:'Пауза',waiting:'Подключение…',ended:'Показ завершён',retry:'Повторное подключение…',
  pausedText:'Ведущий приостановил трансляцию.',endedText:'Ведущий завершил показ. Эту вкладку можно закрыть.',
  slide:'Слайд',following:'Следуем за ведущим',poll:'Опрос',stamps:'Реакции',alignment:'Оценка',
  vote:'Ответить',answered:'Ответ принят',hidden:'Результаты скрыты',error:'Повторите попытку',votes:'Ответов',
  notice:'Локальная незашифрованная сеть. Видео и звук не передаются.',disagree:'Не согласен',agree:'Согласен'
}:{
  guest:'Guest',reactions:['Love','Applause','Brilliant','Funny','Wow','Curious'],
  blocked:'Access limited',blockedText:'The presenter blocked this browser for this session.',
  ask:'Ask a question',review:'The presenter reviews each question before publishing.',send:'Send',
  accepted:'Sent to presenter for review',limit:'Please wait before sending again.',featured:'Audience question',
  live:'Live',paused:'Paused',waiting:'Connecting…',ended:'Ended',retry:'Reconnecting…',
  pausedText:'The presenter paused sharing.',endedText:'The presentation has ended. You can close this tab.',
  slide:'Slide',following:'Following presenter',poll:'Poll',stamps:'Reactions',alignment:'Alignment',
  vote:'Vote',answered:'Vote received',hidden:'Results hidden',error:'Please try again',votes:'Votes',
  notice:'Unencrypted local link. Video and audio stay on the presenter’s device.',disagree:'Disagree',agree:'Agree'
}
document.documentElement.lang=ru?'ru':'en'
const byId=id=>document.getElementById(id)
const statusNode=byId('status')
const placeholder=byId('placeholder')
const screenNode=byId('screen')
const slide=byId('slide')
const polls=byId('polls')
byId('notice').textContent=t.notice
byId('mode').textContent=t.following
let revision=-1
let cards=new Map()
const spotlight=mountSpotlight(ru,interact)
function info(mode,detail='') {
  statusNode.textContent=t[mode]
  statusNode.dataset.mode=mode
  placeholder.hidden=!detail
  placeholder.textContent=detail
  screenNode.hidden=!!detail
  if(detail) {
    spotlight(null)
    polls.replaceChildren()
    if(mode==='blocked'||mode==='ended'){draft.value='';feedback.textContent='';submitQuestion.disabled=true}
    featured.querySelector('p').textContent=''
    cards.clear()
    slide.removeAttribute('src')
    revision=-1
  }
}
function element(parent,tag,text='',style='') {
  const child=document.createElement(tag)
  child.textContent=text
  if(style)child.className=style
  parent.append(child)
  return child
}
function makeCard(poll){
  const root=element(polls,'article')
  const meta=element(root,'div','','metadata')
  element(meta,'span',t[poll.kind])
  const result=element(meta,'span')
  result.setAttribute('role','status')
  const heading=element(root,'h2',poll.question)
  heading.dir='auto'
  const controls=element(root,'div','',poll.kind==='poll'?'actions':'actions compact')
  const card={root,result,buttons:[],busy:false,selected:-1}
  for(const [index,choice] of poll.choices.entries()) {
    const button=element(controls,'button')
    button.type='button'
    const bar=element(button,'progress')
    bar.setAttribute('aria-hidden','true')
    element(button,'span',choice).dir='auto'
    const count=element(button,'strong')
    card.buttons.push({button,bar,count})
    button.addEventListener('click',()=>submit(card,poll.key,index))
  }
  if(poll.kind==='alignment') {
    const ends=element(root,'div','','caption')
    element(ends,'span',t.disagree)
    element(ends,'span',t.agree)
  }
  return card
}
function selection(card,selected){
  card.selected=selected
  for(const [i,{button}] of card.buttons.entries())button.setAttribute('aria-pressed',String(i===selected))
}
async function submit(card,key,index) {
  if(card.busy)return
  card.busy=true
  for(const {button} of card.buttons)button.disabled=true
  try {
    const response=await fetch('vote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,key,index})})
    if(!response.ok)throw Error('Vote unavailable')
    const answer=await response.json()
    selection(card,answer.selected)
    card.result.textContent=answer.selected>=0?t.answered:t.vote
  }catch{
    card.result.textContent=t.error
  }finally{
    await new Promise(resolve=>setTimeout(resolve,220))
    for(const {button} of card.buttons)button.disabled=false
    card.busy=false
  }
}
const reactions=byId('reactions')
const reactionStatus=byId('reaction-status')
const ask=byId('ask')
const draft=byId('draft')
const submitQuestion=byId('send')
const feedback=byId('feedback')
const featured=byId('feature')
featured.querySelector('h3').textContent=t.featured
ask.querySelector('label').textContent=t.ask
feedback.textContent=t.review
draft.addEventListener('input',()=>{feedback.textContent=t.review;submitQuestion.disabled=!draft.value.trim()})
submitQuestion.textContent=t.send
submitQuestion.disabled=true
async function interact(action,data) {
  try {
    const response=await fetch(action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,...data})})
    return response.ok?'':response.status===429?t.limit:t.error
  } catch{return t.error}
}
submitQuestion.addEventListener('click',async()=>{
  if(!draft.value.trim())return
  submitQuestion.disabled=true
  draft.disabled=true
  const error=await interact('ask',{text:draft.value})
  if(!error)draft.value=''
  feedback.textContent=error||t.accepted
  draft.disabled=false
  submitQuestion.disabled=!draft.value.trim()
})
const symbols=[['heart','❤️'],['clap','👏'],['sparkle','✨'],['laugh','😂'],['wow','😮'],['curious','🤔']]
let reacting=false
for(const [i,[kind,glyph]] of symbols.entries()) {
  const button=element(reactions,'button',glyph)
  button.type='button'
  button.dataset.reaction=kind
  button.setAttribute('aria-label',t.reactions[i])
  button.addEventListener('click',async()=>{
    if(reacting)return
    reacting=true
    reactionStatus.textContent=await interact('react',{kind})
    if(!reactionStatus.textContent&&matchMedia('(prefers-reduced-motion: no-preference)').matches)
      button.animate([{transform:'scale(1)'},{transform:'scale(1.13) translateY(-4px)'},{transform:'scale(1)'}],{duration:420})
    setTimeout(()=>{reacting=false},460)
  })
}
function render(view) {
  if(view.blocked)return info('blocked',t.blockedText)
  if(view.paused)return info('paused',t.pausedText)
  info('live')
  byId('mode').textContent=view.guest?t.guest+' '+view.guest:t.following
  featured.hidden=!view.feature
  featured.querySelector('p').textContent=view.feature||''
  reactions.hidden=!view.reactions
  ask.hidden=!view.questions
  if(!view.reactions)reactionStatus.textContent=''
  if(!view.questions){draft.value='';feedback.textContent=t.review;submitQuestion.disabled=true}
  if(view.revision!==revision) {
    revision=view.revision
    slide.src='slide-'+revision+'.jpg'
    slide.alt=t.slide+' '+view.slide
    byId('counter').textContent=t.slide+' '+view.slide+' / '+view.total
    polls.replaceChildren()
    cards.clear()
  }
  spotlight(view)
  const fresh=new Map()
  for(const [index,poll] of view.polls.entries()) {
    const card=cards.get(poll.key)??makeCard(poll)
    fresh.set(poll.key,card)
    selection(card,view.selected[index])
    const total=poll.tallies?.reduce((a,b)=>a+b,0)??0
    const details=poll.tallies?t.votes+' · '+total:t.hidden
    card.result.textContent=card.selected>=0?t.answered+' · '+details:details
    for(const [i,{bar,count}]of card.buttons.entries()) {
      bar.hidden=!poll.tallies
      bar.max=Math.max(total,1)
      bar.value=poll.tallies?.[i]??0
      count.hidden=!poll.tallies
      count.textContent=String(bar.value)
    }
  }
  for(const [id,card] of cards)if(!fresh.has(id))card.root.remove()
  cards=fresh
}
info('waiting',t.waiting)
const stream=new EventSource('events')
stream.onmessage=event=>render(JSON.parse(event.data))
stream.addEventListener('ended',()=>{
  stream.close()
  info('ended',t.endedText)
})
stream.onerror=()=>{
  if(stream.readyState===EventSource.CLOSED)info('ended',t.endedText)
  else info('retry',t.retry)
}

// An entry in the back-forward cache must not retain a controller.
window.addEventListener('pagehide',()=>{spotlight(null);stream.close()})
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
