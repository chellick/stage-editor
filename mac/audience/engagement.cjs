'use strict'

const REACTIONS=new Set(['heart','clap','sparkle','laugh','wow','curious'])
const REACTION_INTERVAL_MS=440, MAX_REACTIONS_PER_SECOND=30
const QUESTION_INTERVAL_MS=5000, MAX_QUESTIONS=300, MAX_PER_GUEST=12
const normalize=text=>text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\s]+/g,' ').trim()

// Browser numbers are ephemeral. The only text broadcast to everyone is taken
// from this room's question list after an explicit approval by the presenter.
function interactions(emit) {
  let blocked=new Set(), start=0, bursts=0
  const queue=new Map()

  function configure(input,projection) {
    const settings=input.controls
    if(!settings)return false
    const next=settings.blocked
    if(!Array.isArray(next)||next.length>600||!next.every(n=>Number.isSafeInteger(n)&&n>0))
      throw Error('Invalid viewer list')
    const changed=next.length!==blocked.size || next.some(n=>!blocked.has(n))
    if(changed)blocked=new Set(next)
    if(!projection.paused){
      projection.reactions=settings.reactions===true
      projection.questions=settings.questions===true
      const feature=projection.questions&&queue.get(settings.feature)
      if(feature&&!blocked.has(feature.guest))projection.feature=feature.text
    }
    return changed
  }
  function interact(guest,action,body,view) {
    const now=Date.now()
    const info={guest:guest.number,slide:view.slide}
    if(action==='react'){
      if(!view.reactions||!REACTIONS.has(body.kind))return 409
      if(now-start>=1000){start=now;bursts=0}
      if(now-(guest.reacted??0)<REACTION_INTERVAL_MS||bursts>=MAX_REACTIONS_PER_SECOND)return 429
      guest.reacted=now
      bursts++
      emit({type:'reaction',kind:body.kind,...info})
      return 200
    }
    if(!view.questions||action!=='ask'||typeof body.text!=='string'||body.text.length>240)return 409
    const text=normalize(body.text)
    if(!text)return 409
    if(now-(guest.asked??0)<QUESTION_INTERVAL_MS||guest.questions>=MAX_PER_GUEST||queue.size>=MAX_QUESTIONS)return 429
    guest.asked=now
    guest.questions=(guest.questions??0)+1
    const question={type:'question',number:queue.size+1,text,...info}
    queue.set(question.number,question)
    emit(question)
    return 200
  }
  return {configure, interact, isBlocked:guest=>blocked.has(guest.number),clear:()=>{queue.clear();blocked.clear()}}
}

module.exports={interactions}
