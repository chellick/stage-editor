import * as v from 'valibot'

import { messageStores } from '@open-pencil/vue/i18n'

import type { Plugin } from './interface'

const reply = v.union([
  v.object({ js: v.pipe(v.string(), v.maxLength(6_000_000)) }),
  v.object({ error: v.pipe(v.string(), v.maxLength(20000)) }),
  v.object({ modules: v.literal(true) })
])
let previous: { text: string; result: Promise<string> } | undefined
function compile(text: string) {
  const t = messageStores.plugins.get()
  return new Promise<string>((resolve, reject) => {
    const task = new Worker('/plugin-compiler/worker.js')
    const timer = setTimeout(() => {
      done()
      reject(Error(t.tsTimeout))
    }, 10000)
    function done() {
      clearTimeout(timer)
      task.terminate()
    }
    task.onerror = () => {
      done()
      reject(Error(t.tsError))
    }
    task.onmessage = ({ data }: MessageEvent<unknown>) => {
      done()
      const parsed = v.safeParse(reply, data)
      if (!parsed.success) {
        reject(Error(t.tsError))
        return
      }
      const item = parsed.output
      if ('js' in item) resolve(item.js)
      else reject(Error('modules' in item ? t.tsModules : item.error))
    }
    task.postMessage(text)
  })
}
/** Reuse one compilation while an input dialog sends incremental queries. The
 * executable text is never persisted as a separate editable source of truth. */
export async function pluginCode(plugin: Pick<Plugin, 'code' | 'typescript'>) {
  if (!plugin.typescript) return plugin.code
  if (plugin.code.length > 1_000_000) throw Error(messageStores.plugins.get().tsSize)
  if (previous?.text === plugin.code) return previous.result
  const result = compile(plugin.code)
  previous = { text: plugin.code, result }
  try {
    return await result
  } catch (error) {
    if (previous?.result === result) previous = undefined
    throw error
  }
}
