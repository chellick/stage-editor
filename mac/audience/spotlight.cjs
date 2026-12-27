'use strict'

const INVITE_MS = 45000
const HEARTBEAT_MS = 25000
const MIN_MOVE_MS = 180
const positive = value => Number.isSafeInteger(value) && value > 0
const step = value => Number.isSafeInteger(value) && value >= 0

/**
 * One invitation, and only the accepting SSE connection may direct the show.
 * The guest cookie identifies an audience member. A separate, rotating ticket
 * binds this control to one tab and one invitation. Neither crosses the host IPC.
 */
function spotlight({emit, notify, connections, token, blocked, clock=()=>performance.now()}) {
  let lastRequest = 0
  let invitation = null
  let owner = null
  let expires = 0
  let timer
  let progress
  const offers = new Map()

  function event(status) {
    emit({type:'spotlight', guest:invitation.guest, request:invitation.request, status})
  }

  function cancel(status, broadcast=true) {
    if (!invitation) return
    clearTimeout(timer)
    offers.clear()
    owner = null
    if (status) event(status)
    invitation = null
    if (broadcast) notify()
  }

  function expired() {
    if (!invitation || clock() < expires) return false
    cancel('expired')
    return true
  }

  function arm(duration) {
    clearTimeout(timer)
    expires = clock() + duration
    const check = () => {
      if (!invitation || expired()) return
      // Timers can fire fractionally early on a monotonic clock.
      timer = setTimeout(check,Math.max(1,Math.ceil(expires-clock())))
      timer.unref()
    }
    timer = setTimeout(check, duration)
    timer.unref()
  }

  function configure(input, view) {
    const next = input.controls?.spotlight
    const state = input.progress
    progress = null
    if (state && step(state.steps) && step(state.played) && state.played <= state.steps) {
      progress = {played:state.played, steps:state.steps, ready:state.ready===true,
        minimum:state.automatic===true ? 1 : 0}
    }
    if (!next || view.paused || !progress) {
      cancel(null,false)
      return
    }
    const {guest, request} = next
    if (!positive(guest) || guest>600 || !positive(request)) throw Error('Invalid invitation')
    // A grant can be present in several queued frames while the host receives a
    // disconnect, decline or expiry. Never revive that grant from a stale frame.
    if (request <= lastRequest) {
      if (invitation && blocked({number:invitation.guest})) cancel('ended',false)
      return
    }
    cancel(null,false)
    lastRequest = request
    invitation = {guest, request}
    for (const client of connections) {
      if (client.guest.number===guest && !client.res.destroyed && !blocked(client.guest))
        offers.set(client,token())
    }
    if (!offers.size) cancel('ended',false)
    else arm(INVITE_MS)
  }

  function disconnect(client) {
    if (owner?.client===client || (offers.delete(client) && !offers.size))
      cancel('ended')
  }

  function state(client) {
    if (owner) {
      const current = {presenter:invitation.guest}
      if (owner.client===client)
        current.control = {state:'live', ticket:owner.ticket, ...progress}
      return current
    }
    const offered = offers.get(client)
    return offered ? {control:{state:'offer',ticket:offered}} : {}
  }

  function reply(guest, ticket, action) {
    const client = [...offers.keys()].find(v=>v.guest===guest&&offers.get(v)===ticket)
    if (!client || !connections.has(client) || client.res.destroyed) return 403
    if (action==='decline') {
      cancel('declined')
      return 200
    }
    if (action!=='accept') return 409
    offers.clear()
    owner = {client,ticket:token(),lastAt:-Infinity,lastRevision:-1}
    arm(HEARTBEAT_MS)
    event('accepted')
    notify()
    return 200
  }

  function control(guest, body, view, revision) {
    if (!invitation || expired() || view.paused || blocked(guest) || guest.number!==invitation.guest)
      return 403
    const {ticket,action} = body
    if (!owner) return reply(guest,ticket,action)
    if (owner.client.guest!==guest || owner.ticket!==ticket || owner.client.res.destroyed ||
       !connections.has(owner.client)) return 403
    if (action==='release') {
      cancel('released')
      return 200
    }
    if (action==='pulse') {
      arm(HEARTBEAT_MS)
      return 200
    }
    if (!progress?.ready || body.revision!==revision || owner.lastRevision===revision) return 409
    if (!['next','previous','jump'].includes(action)) return 409
    if (action==='jump' && (!positive(body.target) || body.target>view.total || body.target===view.slide)) return 409
    if (action==='previous' && view.slide===1 && progress.played<=progress.minimum) return 409
    if (action==='next' && view.slide===view.total && progress.played===progress.steps) return 409
    const now = clock()
    if (now-owner.lastAt<MIN_MOVE_MS) return 429
    owner.lastRevision = revision
    owner.lastAt = now
    arm(HEARTBEAT_MS)
    // Project the known fields only. Remote input never receives a generic
    // command path to the host, editing APIs, private notes or presenter tools.
    const move = {type:'navigate',guest:guest.number,request:invitation.request,
      slide:view.slide, played:progress.played, action}
    if (action==='jump') move.target=body.target
    emit(move)
    return 200
  }

  return {configure,disconnect,state,control,close:()=>cancel(null,false)}
}

module.exports={spotlight}
