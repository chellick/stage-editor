export interface Timer {
  started: number
  until: number | null
  frozen: number | null
}

export function startTimer(started: number, minutes?: number): Timer {
  return { started, until: minutes ? Math.round(minutes * 60) : null, frozen: null }
}

export function toggleTimer(timer: Timer, now: number): Timer {
  if (timer.frozen === null) return { ...timer, frozen: now }
  return { ...timer, started: timer.started + now - timer.frozen, frozen: null }
}

export function readTimer(timer: Timer, now: number) {
  const elapsed = Math.max(0, Math.floor(((timer.frozen ?? now) - timer.started) / 1000))
  const value = timer.until === null ? elapsed : timer.until - elapsed
  const minutes = Math.floor(Math.abs(value) / 60)
  const rest = String(Math.abs(value) % 60).padStart(2, '0')
  const lead =
    minutes >= 60
      ? Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
      : String(minutes)
  return {
    expired: timer.until !== null && value <= 0,
    text: (value < 0 ? '+' : '') + lead + ':' + rest
  }
}
