import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import * as v from 'valibot'

import { messageStores } from '@open-pencil/vue/i18n'

import { downloadBlob } from '@/app/document/io/browser'
import { pickBrowserSaveFile } from '@/app/document/io/capability'

import { pluginCode } from './compile'
import { uiFiles, type Plugin, type PluginCommand } from './interface'
import { parameterFields } from './parameters'
import { badKey } from './surface'

const MAX_ARCHIVE = 8 * 1024 * 1024
const label = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(120))
const uiName = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(80),
  v.check((value) => !badKey(value))
)
const manifestSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.object({
    capabilities: v.optional(v.array(v.string())),
    ...parameterFields,
    name: label,
    main: v.string(),
    stageSource: v.optional(v.string()),
    editorType: v.optional(v.array(v.string())),
    ui: v.optional(v.union([v.string(), v.record(uiName, v.string())])),
    menu: v.optional(v.array(v.unknown()))
  })
)
const itemSchema = v.object({
  name: v.optional(label),
  command: v.optional(label),
  menu: v.optional(v.array(v.unknown())),
  separator: v.optional(v.boolean()),
  ...parameterFields
})
function fail(): never {
  throw Error(messageStores.plugins.get().invalid)
}
function commands(
  items: unknown[],
  result: PluginCommand[] = [],
  group = '',
  level = 0
): PluginCommand[] {
  if (level > 8 || items.length > 128) fail()
  for (const entry of items) {
    const row = v.safeParse(itemSchema, entry)
    if (!row.success) fail()
    const { name, command, menu, parameters, parameterOnly } = row.output
    if (command)
      result.push({
        name: name ?? command,
        command,
        parameters,
        parameterOnly,
        ...(group ? { group } : {})
      })
    if (menu)
      commands(menu, result, [group, name].filter(Boolean).join(' › ').slice(0, 240), level + 1)
    if (result.length > 128) fail()
  }
  return result
}
function relative(name: string) {
  const cleaned = name.replace(/^(\.\/)+/, '')
  if (
    !cleaned ||
    cleaned.includes('\\') ||
    cleaned.includes('\0') ||
    cleaned.includes(':') ||
    cleaned.split('/').some((part) => !part || part === '.' || part === '..' || part === '__MACOSX')
  )
    fail()
  return cleaned
}

type Entry = { size: number; read: () => Promise<string> }
async function fromPackage(entries: Map<string, Entry>): Promise<Plugin> {
  const t = messageStores.plugins.get()
  // Prefer a top-level manifest, ignoring dependencies and build helpers in a working folder.
  const path = Array.from(entries.keys())
    .filter(
      (path) => /(?:^|\/)manifest\.json$/.test(path) && !path.split('/').includes('node_modules')
    )
    .sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length)[0]
  if (!path) fail()
  const prefix = path.slice(0, -'manifest.json'.length)
  let total = 0
  async function source(key: string, kind: 'main' | 'ui' | 'manifest') {
    const entry = entries.get(prefix + relative(key))
    if (!entry) fail()
    total += entry.size
    if (
      total > MAX_ARCHIVE ||
      entry.size > (kind === 'main' ? 6_000_000 : kind === 'ui' ? 2_000_000 : 500_000)
    )
      throw Error(t.sizeError)
    return entry.read()
  }
  const parsed = v.safeParse(manifestSchema, await source('manifest.json', 'manifest'))
  if (!parsed.success) fail()
  const { name, main, ui, menu, parameters, parameterOnly } = parsed.output
  const types = parsed.output.editorType ?? []
  const figjam = types.length === 1 && types[0] === 'figjam'
  const design = figjam || (types.includes('figma') && !types.includes('slides'))
  const textReview = parsed.output.capabilities?.includes('textreview')
  const declared = parsed.output.stageSource
  // A Stage ZIP includes the TS source and portable compiled JS. Show and execute
  // only the source the person can inspect. Never execute a hidden second file.
  const key = declared && /\.ts$/i.test(declared) ? declared : main
  const typescript = /\.ts$/i.test(key)
  const code = await source(key, 'main')
  if (!code.trim()) fail()
  const options = commands(menu ?? [])
  const plugin: Plugin = {
    id: crypto.randomUUID(),
    name,
    code,
    html: '',
    parameters,
    parameterOnly,
    design,
    figjam,
    typescript,
    textReview
  }
  const license = entries.get(prefix + 'LICENSE.md')
  if (license && license.size <= 65536) plugin.license = await license.read()
  if (options.length) {
    plugin.commands = options
    plugin.command = options[0].command
  }
  if (typeof ui === 'string') plugin.html = await source(ui, 'ui')
  else if (ui) {
    const keys = Object.keys(ui)
    if (keys.length > 40) fail()
    const primary = Object.hasOwn(ui, 'main') ? 'main' : keys[0]
    if (primary) {
      plugin.primary = primary
      plugin.html = await source(ui[primary], 'ui')
      const panels: Record<string, string> = {}
      for (const key of keys) if (key !== primary) panels[key] = await source(ui[key], 'ui')
      plugin.panels = panels
    }
  }
  return plugin
}

/** Read the manifest and only its declared sources from a user-selected folder.
 * No build commands, scripts, dependencies, or remote assets are run at import. */
export async function readPluginFolder(files: readonly File[]): Promise<Plugin> {
  const entries = new Map<string, Entry>()
  for (const file of files) {
    const path = file.webkitRelativePath || file.name
    if (
      (!/\.(?:[cm]?js|ts|html?|json)$/i.test(path) && !/(?:^|\/)LICENSE\.md$/.test(path)) ||
      /(?:^|\/)(?:node_modules|__MACOSX|\.git)\//.test(path)
    )
      continue
    entries.set(relative(path), { size: file.size, read: () => file.text() })
  }
  return fromPackage(entries)
}
export async function readPlugin(file: File): Promise<Plugin> {
  const t = messageStores.plugins.get()
  if (file.size > MAX_ARCHIVE) throw Error(t.sizeError)
  if (/\.(?:[cm]?js|ts)$/i.test(file.name)) {
    if (file.size > 6_000_000) throw Error(t.sizeError)
    return {
      id: crypto.randomUUID(),
      name: file.name.replace(/\.(?:[cm]?js|ts)$/i, '').slice(0, 120),
      code: await file.text(),
      typescript: /\.ts$/i.test(file.name),
      html: ''
    }
  }
  let total = 0
  let archive: Record<string, Uint8Array>
  try {
    archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (entry) => {
        const name = entry.name
        if (
          name.includes('__MACOSX') ||
          (!/\.(?:[cm]?js|ts|html?|json)$/i.test(name) && !/(?:^|\/)LICENSE\.md$/.test(name))
        )
          return false
        relative(name)
        total += entry.originalSize
        if (total > MAX_ARCHIVE) throw Error(t.sizeError)
        return true
      }
    })
  } catch {
    throw Error(total > MAX_ARCHIVE ? t.sizeError : t.invalid)
  }
  const entries = new Map<string, Entry>()
  for (const [path, bytes] of Object.entries(archive)) {
    entries.set(relative(path), { size: bytes.length, read: async () => strFromU8(bytes) })
  }
  return fromPackage(entries)
}
function exportMenu(script: Plugin) {
  const { name, command, commands } = script
  if (!commands?.length) return command ? [{ name, command }] : undefined
  type MenuItem = Omit<PluginCommand, 'command'> & { command?: string; menu?: MenuItem[] }
  const menu: MenuItem[] = []
  for (const item of commands) {
    let target = menu
    for (const parent of item.group?.split(' › ') ?? []) {
      let group = target.find((x) => x.menu && x.name === parent)
      if (!group) {
        group = { name: parent, menu: [] }
        target.push(group)
      }
      target = group.menu ?? []
    }
    const { name, command, parameters, parameterOnly } = item
    target.push({ name, command, parameters, parameterOnly })
  }
  return menu
}
export async function exportPlugin(script: Plugin) {
  const { name, html } = script
  const files: Zippable = { 'code.js': strToU8(await pluginCode(script)) }
  if (script.typescript) files['code.ts'] = strToU8(script.code)
  if (script.license) files['LICENSE.md'] = strToU8(script.license)
  let ui: string | Record<string, string> | undefined
  if (script.primary) {
    ui = {}
    let index = 0
    for (const [key, body] of Object.entries(uiFiles(script))) {
      const path = 'panels/' + String(index++) + '.html'
      ui[key] = path
      files[path] = strToU8(body)
    }
  } else if (html) {
    ui = 'ui.html'
    files[ui] = strToU8(html)
  }
  const manifest = {
    name,
    api: '1.0.0',
    capabilities: script.textReview ? ['textreview'] : undefined,
    editorType: script.design ? [script.figjam ? 'figjam' : 'figma'] : ['slides'],
    main: 'code.js',
    stageSource: script.typescript ? 'code.ts' : undefined,
    ui,
    parameters: script.parameters,
    parameterOnly: script.parameterOnly,
    networkAccess: { allowedDomains: ['none'] },
    menu: exportMenu(script)
  }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  const filename = (name.replace(/[^\p{L}\p{N}_. -]/gu, '-') || 'plugin') + '.zip'
  const total = Object.values(files).reduce<number>(
    (n, data) => n + (data instanceof Uint8Array ? data.byteLength : 0),
    0
  )
  if (total > MAX_ARCHIVE) throw Error(messageStores.plugins.get().sizeError)
  const bytes = zipSync(files)
  if (bytes.length > MAX_ARCHIVE) throw Error(messageStores.plugins.get().sizeError)
  const handle = await pickBrowserSaveFile({ suggestedName: filename })
  if (!handle) {
    downloadBlob(bytes, filename, 'application/zip')
    return
  }
  const stream = await handle.createWritable()
  try {
    await stream.write(bytes.slice())
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => {})
    throw error
  }
}
