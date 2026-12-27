import { reactions, type Reaction, type SlideReport } from './schema'

export function audienceReport(clock: () => number = () => performance.now()) {
  const records = new Map<number, SlideReport>()
  const visitors = new Set<number>()
  let visible: SlideReport | undefined
  let previous = 0
  let last = 0
  let connected = 0
  let peak = 0
  function elapsed() {
    const now = Math.round(clock())
    if (visible) visible.milliseconds += Math.max(0, now - last)
    last = now
  }
  function show(slide: number | null) {
    if (slide === visible?.slide) return
    elapsed()
    if (slide === null) {
      visible = undefined
      return
    }
    const record = records.get(slide) ?? {
      slide,
      visits: 0,
      milliseconds: 0,
      viewers: 0,
      submissions: 0,
      questions: 0,
      counts: { heart: 0, clap: 0, sparkle: 0, laugh: 0, wow: 0, curious: 0 }
    }
    if (slide !== previous) record.visits++
    record.viewers = Math.max(record.viewers, connected)
    previous = slide
    records.set(slide, record)
    visible = record
  }
  function roster(active: number[]) {
    for (const id of active) visitors.add(id)
    connected = active.length
    peak = Math.max(peak, connected)
    if (visible) visible.viewers = Math.max(visible.viewers, connected)
  }
  function interact(action: Reaction | 'question' | 'vote', slide?: number) {
    const row = slide === undefined ? visible : records.get(slide)
    if (!row) return
    if (action === 'vote') row.submissions++
    else if (action === 'question') row.questions++
    else row.counts[action]++
  }
  function summary() {
    elapsed()
    return {
      peak,
      visitors: visitors.size,
      slides: [...records.values()]
        .sort((a, b) => a.slide - b.slide)
        .map((row) => ({ ...row, counts: { ...row.counts } }))
    }
  }
  return { show, roster, interact, summary }
}

/** Export only numbers and constant headings. No attendee numbers, question text or document data. */
export function reportCsv(rows: SlideReport[]) {
  return (
    [
      ['slide', 'visits', 'seconds', 'peak_viewers', 'poll_actions', 'questions', ...reactions],
      ...rows.map((row) => [
        row.slide,
        row.visits,
        (row.milliseconds / 1000).toFixed(3),
        row.viewers,
        row.submissions,
        row.questions,
        ...reactions.map((kind) => row.counts[kind])
      ])
    ]
      .map((row) => row.join(','))
      .join('\r\n') + '\r\n'
  )
}
