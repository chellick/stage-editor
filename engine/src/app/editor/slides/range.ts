/** Position numbers count skipped slides too. A missing, malformed, or oversized range
 * must never silently turn into "export everything". First occurrence wins. */
export function slideRange(text: string, count: number): number[] | null {
  const clean = text.trim()
  if (!clean) return []
  if (clean.length > 200000 || count < 1 || !Number.isSafeInteger(count)) return null
  let steps = 0
  const indices = new Set<number>()
  for (const token of clean.split(/[,;，\n]/u)) {
    const parts = /^\s*(\d{1,7})(?:\s*[-–—]\s*(\d{1,7}))?\s*$/u.exec(token)
    if (!parts) return null
    const a = Number(parts[1]),
      b = Number(parts[2] ?? parts[1])
    if (a < 1 || b < 1 || a > count || b > count) return null
    steps += Math.abs(b - a) + 1
    if (steps > Math.max(100000, count * 4)) return null
    for (let i = a; ; i += a < b ? 1 : -1) {
      indices.add(i)
      if (i === b) break
    }
  }
  return [...indices]
}

export function printRange(values: readonly number[]) {
  const parts: string[] = []
  for (let i = 0; i < values.length; i++) {
    const start = values[i]
    const direction = values[i + 1] - start
    if (Math.abs(direction) === 1) {
      while (values[i + 1] - values[i] === direction) i++
    }
    parts.push(values[i] === start ? String(start) : start + '–' + values[i])
  }
  return parts.join(', ')
}
