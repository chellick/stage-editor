import { createEventHook } from '@vueuse/core'
import type { DBSchema } from 'idb'
import * as v from 'valibot'
import { shallowRef } from 'vue'

import { messageStores } from '@open-pencil/vue/i18n'

import { connectAppDatabase } from '@/app/storage/idb'
import { activeTab } from '@/app/tabs'

import type { Plugin } from './interface'
import { parameterFields } from './parameters'
import { badKey } from './surface'

interface Scripts extends DBSchema {
  scripts: { key: string; value: Plugin }
  drafts: { key: string; value: Plugin }
}
const plugins = connectAppDatabase<Scripts>({
  name: 'stage-local-plugins',
  version: 2,
  callbacks: {
    upgrade(database) {
      if (!database.objectStoreNames.contains('scripts'))
        database.createObjectStore('scripts', { keyPath: 'id' })
      if (!database.objectStoreNames.contains('drafts'))
        database.createObjectStore('drafts', { keyPath: 'id' })
    }
  }
})
const title = v.pipe(v.string(), v.maxLength(120))
const html = v.pipe(v.string(), v.maxLength(2_000_000))
const panelKey = v.pipe(
  v.string(),
  v.maxLength(80),
  v.check((k) => !badKey(k))
)
const fields = v.object({
  id: v.pipe(v.string(), v.uuid()),
  name: title,
  code: v.pipe(v.string(), v.maxLength(6_000_000)),
  html,
  ...parameterFields,
  command: v.optional(title),
  commands: v.optional(
    v.pipe(
      v.array(
        v.object({
          ...parameterFields,
          name: title,
          command: title,
          group: v.optional(v.pipe(v.string(), v.maxLength(240)))
        })
      ),
      v.maxLength(128)
    )
  ),
  design: v.optional(v.boolean()),
  figjam: v.optional(v.boolean()),
  textReview: v.optional(v.boolean()),
  typescript: v.optional(v.boolean()),
  license: v.optional(v.pipe(v.string(), v.maxLength(65536))),
  primary: v.optional(panelKey),
  panels: v.optional(v.record(panelKey, html))
})
export const installed = shallowRef<Plugin[]>([])
export const drafts = shallowRef<Plugin[]>([])
export const lastKey = 'stage:last-plugin'
function validate(script: Plugin) {
  const parsed = v.safeParse(fields, script)
  if (!parsed.success) throw Error(messageStores.plugins.get().invalid)
  const { code, html, panels } = parsed.output
  if (
    [code, html, ...Object.values(panels ?? {})].reduce((n, text) => n + text.length, 0) > 8_000_000
  )
    throw Error(messageStores.plugins.get().sizeError)
  return parsed.output
}
export async function listPlugins() {
  const db = await plugins.open()
  const read = async (key: 'scripts' | 'drafts') =>
    (await db.getAll(key))
      .flatMap((row) => {
        const checked = v.safeParse(fields, row)
        return checked.success ? [checked.output] : []
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  ;[installed.value, drafts.value] = await Promise.all([read('scripts'), read('drafts')])
}
export async function savePlugin(script: Plugin) {
  const data = validate(script)
  if (!data.name.trim() || !data.code.trim()) throw Error(messageStores.plugins.get().invalid)
  const tx = (await plugins.open()).transaction(['scripts', 'drafts'], 'readwrite')
  await Promise.all([
    tx.objectStore('scripts').put(data),
    tx.objectStore('drafts').delete(data.id),
    tx.done
  ])
  await listPlugins()
}
export async function saveDraft(script: Plugin) {
  const data = validate(script)
  const db = await plugins.open()
  await db.put('drafts', data)
  drafts.value = [data, ...drafts.value.filter((x) => x.id !== data.id)]
}
export async function discardDraft(id: string) {
  await (await plugins.open()).delete('drafts', id)
  drafts.value = drafts.value.filter((x) => x.id !== id)
}
export async function removePlugin(id: string) {
  const tx = (await plugins.open()).transaction(['scripts', 'drafts'], 'readwrite')
  await Promise.all([
    tx.objectStore('scripts').delete(id),
    tx.objectStore('drafts').delete(id),
    tx.done
  ])
  localStorage.removeItem('stage:storage:' + id)
  if (localStorage.getItem(lastKey) === id) {
    localStorage.removeItem(lastKey)
    localStorage.removeItem(lastKey + ':command')
  }
  await listPlugins()
}
const hooks = createEventHook<{ tab: string; script: Plugin; edit: boolean }>()
export const onPluginRequest = hooks.on
export function requestPlugin(script: Plugin, edit = false) {
  const tab = activeTab.value?.id
  if (tab)
    void hooks.trigger({
      tab,
      script: { ...script, panels: script.panels && { ...script.panels } },
      edit
    })
}
