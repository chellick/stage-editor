'use strict'

function mountSpotlight(ru, interact) {
  const labels = ru ? {
    invite:'Вас приглашают вести показ', accept:'Принять', decline:'Отказаться',
    permission:'Вы сможете переключать слайды и шаги для всех зрителей. Заметки останутся у ведущего.',
    active:'Вы ведёте показ', release:'Вернуть управление', previous:'Назад', next:'Далее',
    presenting:'Ведёт', destination:'Слайд', jump:'Перейти', step:'Шаг', hold:'Подождите…'
  } : {
    invite:'You’re invited to present', accept:'Accept', decline:'Decline',
    permission:'You can change slides and steps for everyone. Speaker notes stay with the host.',
    active:'You’re presenting', release:'Return control', previous:'Previous', next:'Next',
    presenting:'Presenting', destination:'Slide', jump:'Go', step:'Step', hold:'Please wait…'
  }
  const get=id=>document.getElementById(id)
  const root=get('spotlight'), badge=get('controller'), issue=get('remote-error')
  const number=get('number'), jump=get('go'), release=get('release')
  const previous=get('previous'), next=get('next'), decline=get('decline'), accept=get('accept')
  const step=get('step'), turn=get('turn')
  let view=null, current=null, pulse=0, busy=false, unlock=0, jumping=false

  for (const id of ['accept','decline','permission','release','destination'])
    get(id).textContent=labels[id]
  jump.textContent=labels.jump
  previous.querySelector('span').textContent=labels.previous
  next.querySelector('span').textContent=labels.next

  function target() {
    if (!view || !/^[1-9][0-9]*$/.test(number.value)) return
    const id=Number(number.value)
    return id<=view.total && id!==view.slide ? id : undefined
  }

  function buttons(){
    const available=!busy && current?.state==='live' && current.ready
    previous.disabled=!available || (view.slide===1 && current.played<=current.minimum)
    next.disabled=!available || (view.slide===view.total && current.played>=current.steps)
    accept.disabled=decline.disabled=busy
    jump.disabled=!available || !target()
    release.disabled=false
  }

  async function send(action, destination) {
    if (!current || (busy && action!=='release')) return
    const ticket=current.ticket
    const rev=view.revision
    const navigates=['next','previous','jump'].includes(action)
    issue.textContent=''
    busy=true
    if (action==='jump') jumping=true
    buttons()
    if (action==='release') release.disabled=true
    const error=await interact('control',{action,ticket,target:destination})
    if (!current || current.ticket!==ticket) return
    issue.textContent=error
    // Keep rapid taps from skipping a step before its new canvas is delivered.
    clearTimeout(unlock)
    unlock=setTimeout(()=>{
      if (current?.ticket!==ticket) return
      busy=false
      if (error || rev===view.revision) jumping=false
      buttons()
    },navigates ? 210 : 0)
  }

  for(const [button,action] of [[previous,'previous'],[next,'next'],[accept,'accept'],[decline,'decline'],[release,'release']]){
    button.addEventListener('click',()=>send(action))
  }
  jump.addEventListener('click',()=>send('jump',target()))
  number.addEventListener('input',()=>{issue.textContent='';buttons()})
  number.addEventListener('focus',()=>number.select())
  number.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!jump.disabled){event.preventDefault();jump.click()}
    if(event.key==='Escape'){number.value=String(view.slide);number.blur();buttons()}
  })
  document.addEventListener('keydown',event=>{
    if(current?.state!=='live'||event.defaultPrevented||event.isComposing||
      event.altKey||event.metaKey||event.ctrlKey||event.shiftKey)return
    if(event.target.closest('input,textarea,select,[contenteditable]'))return
    if(event.target.closest('button')&&(event.key===' '||event.key==='Enter'))return
    let button
    if (['ArrowLeft','ArrowUp','PageUp'].includes(event.key))button=previous
    if (['ArrowRight','ArrowDown','PageDown',' ','Enter'].includes(event.key))button=next
    if (!button)return
    event.preventDefault()
    if (!event.repeat&&!button.disabled)button.click()
  })

  return function update(frame) {
    const changed=current?.ticket!==frame?.control?.ticket
    const moved=view?.revision!==frame?.revision
    view=frame
    current=frame?.control ?? null
    if (changed || !current){
      clearInterval(pulse)
      clearTimeout(unlock)
      busy=jumping=false
      issue.textContent=''
      number.value=''
    }
    const active=current?.state==='live'
    badge.hidden=!frame?.presenter||active
    badge.textContent=badge.hidden?'':labels.presenting+' · '+frame.presenter
    root.hidden=!current
    if (!current)return
    root.dataset.state=current.state
    turn.textContent=active?labels.active:labels.invite
    get('invite').hidden=active
    get('remote').hidden=release.hidden=!active
    if (active) {
      if(changed){
        const ticket=current.ticket
        pulse=setInterval(async ()=>{
          const error=await interact('control',{action:'pulse',ticket})
          if(error&&current?.ticket===ticket)issue.textContent=error
        },6000)
      }
      if(changed || (moved && (jumping || document.activeElement!==number))){
        number.value=String(frame.slide)
        jumping=false
      }
      if (moved) issue.textContent=''
      const progress=current.steps?labels.step+' '+current.played+' / '+current.steps:''
      step.textContent=current.ready?progress:labels.hold
    }
    buttons()
    if (changed && document.activeElement?.tagName!=='TEXTAREA')
      root.scrollIntoView({block:'nearest',behavior:'instant'})
  }
}
