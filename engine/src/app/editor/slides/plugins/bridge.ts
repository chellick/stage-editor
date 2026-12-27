import * as v from 'valibot'

import { FigmaNodeProxy, flushPendingLayout, type FigmaAPI } from '@open-pencil/core/figma-api'
import { slideRows, slideSettings } from '@open-pencil/scene-graph/slides'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import type { EditorStore } from '@/app/editor/active-store'
import { mediaSlide } from '@/app/editor/slides/media/actions'

import type { Plugin, PluginPanel, PluginSink } from './interface'
import { MediaBindings } from './media'
import { preparePanel } from './panel-style'
import { fillResult, type Startup } from './parameters'
import { slideCall, slideApiKeys } from './slides-api'
import { apiKeys, badKey, createLayers, members, stageKeys, writable } from './surface'

const MAX_PAYLOAD = 6 * 1024 * 1024
const packet = v.pipe(
  v.string(),
  v.maxLength(MAX_PAYLOAD),
  v.parseJson(),
  v.tuple([
    v.picklist(['get', 'call', 'set', 'host']),
    v.pipe(v.number(), v.integer(), v.minValue(0)),
    v.pipe(v.string(), v.maxLength(96)),
    v.pipe(v.array(v.unknown()), v.maxLength(80))
  ])
)
const panelSize = v.object({
  themeColors: v.optional(v.boolean()),
  position: v.optional(v.object({ x: v.number(), y: v.number() })),
  visible: v.optional(v.boolean()),
  width: v.optional(v.number()),
  height: v.optional(v.number()),
  title: v.optional(v.string())
})
const saved = v.pipe(v.string(), v.parseJson(), v.array(v.tuple([v.string(), v.string()])))
function requireString(input: unknown, max = 1_000_000) {
  if (typeof input !== 'string' || input.length > max)
    throw TypeError('Expected a string with at most ' + max + ' characters.')
  return input
}
function checkedNode(input: unknown) {
  if (!(input instanceof FigmaNodeProxy)) throw TypeError('Expected a document node.')
  return input
}
function restrictedSize(value: number | undefined, fallback: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(value ?? fallback)))
}
type Contact = { target: object; kind: 'api' | 'node' | 'object' | 'stage' }
type Pending = { ticket: number; packet: string }
type Plain = Record<string, unknown>
function record(item: unknown): item is Plain {
  return !!item && typeof item === 'object' && !Array.isArray(item)
}

export class PluginBridge {
  readonly api: FigmaAPI
  readonly pending = new Set<Promise<Pending>>()
  panel: PluginPanel | null = null
  closed = false
  dropConsumed = false
  readonly listeners = new Set<string>()
  private revision = 0
  private current: string | undefined
  private focus: string | undefined
  private changedSelection = false
  private calls = 0
  private bytes = 0
  private serial = 0
  private readonly contacts: Contact[] = []
  private readonly references = new WeakMap<object, number>()
  private readonly storage: Map<string, string>
  private readonly storageName: string
  private dirty = false
  private readonly namespace: string
  private added = 0
  private intervals = new Map<number, ReturnType<typeof setInterval>>()
  private bindings: MediaBindings
  constructor(
    private store: EditorStore,
    private plugin: Plugin,
    private sink: PluginSink,
    private signal: AbortSignal,
    private startup: Startup = {}
  ) {
    this.bindings = new MediaBindings(store, startup.media)
    signal.addEventListener(
      'abort',
      () => {
        for (const timer of this.intervals.values()) clearInterval(timer)
        this.intervals.clear()
      },
      { once: true }
    )
    this.api = makeFigmaFromStore(store, store.state.currentPageId, signal)
    this.current = mediaSlide(store)?.id
    this.register(this.api, 'api')
    this.register({}, 'stage')
    this.register(this.api.viewport, 'object')
    this.register(this.api.variables, 'object')
    this.register(this.api.util, 'object')
    this.register(this.api.motion, 'object')
    this.namespace = 'stage-plugin-' + plugin.id
    this.storageName = 'stage:storage:' + plugin.id
    const initial = v.safeParse(saved, localStorage.getItem(this.storageName) ?? '[]')
    this.storage = new Map(initial.success ? initial.output : [])
  }
  begin() {
    this.signal.throwIfAborted()
    this.calls = 0
    this.bytes = 0
    this.added = 0
    this.changedSelection = false
    this.focus = undefined
    const { state } = this.store
    this.current = mediaSlide(this.store)?.id
    if (this.api.currentPageId !== state.currentPageId)
      this.api.currentPage = this.api.wrapNode(state.currentPageId)
    this.api.currentPage.selection = Array.from(state.selectedIds).flatMap((id) => {
      const node = this.api.getNodeById(id)
      return node ? [node] : []
    })
  }
  private register(target: object, kind: Contact['kind']) {
    let index = this.references.get(target)
    if (index === undefined) {
      if (this.contacts.length > 100_000) throw RangeError('Too many object references.')
      index = this.contacts.push({ target, kind }) - 1
      this.references.set(target, index)
    }
    return { __stage: 'ref', index, kind }
  }
  private pack(item: unknown, depth = 0): unknown {
    if (depth > 32) throw RangeError('Value is nested too deeply.')
    if (item === undefined) return { __stage: 'empty' }
    if (item === this.api.mixed) return { __stage: 'mixed' }
    if (typeof item === 'function') return { __stage: 'method' }
    if (!item || typeof item !== 'object') return item
    if (item instanceof Uint8Array) {
      if (item.length > 4_000_000) throw RangeError('Use a smaller image for this plugin.')
      return { __stage: 'data', value: this.api.base64Encode(item) }
    }
    if (item instanceof FigmaNodeProxy) return this.register(item, 'node')
    if (Array.isArray(item)) return item.map((child) => this.pack(child, depth + 1))
    const prototype = Object.getPrototypeOf(item)
    if (
      this.references.has(item) ||
      (prototype !== null && prototype !== Object.prototype) ||
      'getBytesAsync' in item
    ) {
      return this.register(item, 'object')
    }
    return Object.fromEntries(
      Object.entries(item)
        .filter(([k]) => !badKey(k) && k !== '__stage')
        .map(([k, val]) => [k, this.pack(val, depth + 1)])
    )
  }
  private unpack(item: unknown, depth = 0): unknown {
    if (depth > 32) throw RangeError('Value is nested too deeply.')
    if (
      typeof item === 'number' &&
      (!Number.isFinite(item) || Math.abs(item) > Number.MAX_SAFE_INTEGER)
    )
      throw RangeError('Invalid number.')
    if (Array.isArray(item)) return item.map((child) => this.unpack(child, depth + 1))
    if (!record(item)) return item
    if (item.__stage === 'empty') return undefined
    if (item.__stage === 'mixed') return this.api.mixed
    if (item.__stage === 'data')
      return this.api.base64Decode(requireString(item.value, MAX_PAYLOAD))
    if (item.__stage === 'ref') {
      if (!Number.isSafeInteger(item.index) || typeof item.index !== 'number')
        throw TypeError('Invalid reference.')
      const contact = this.contacts[item.index]
      if (contact?.kind !== 'node' && contact?.kind !== 'object') throw TypeError('Unknown object.')
      return contact.target
    }
    return Object.fromEntries(
      Object.entries(item).map(([k, val]) => {
        if (badKey(k) || k === '__stage') throw TypeError('Invalid key.')
        return [k, this.unpack(val, depth + 1)]
      })
    )
  }
  /** Values for a panel may carry nested byte arrays, never references to the editor. */
  private panelData(item: unknown, depth = 0): unknown {
    if (depth > 32) throw RangeError('Message is nested too deeply.')
    if (Array.isArray(item)) return item.map((child) => this.panelData(child, depth + 1))
    if (!record(item)) return item
    if (item.__stage === 'empty') return undefined
    if (item.__stage === 'data' || item.__stage === 'bytes') {
      const bytes = this.api.base64Decode(requireString(item.value, MAX_PAYLOAD))
      if (bytes.length > 4_000_000) throw RangeError('Image exceeds the plugin message limit.')
      return item.__stage === 'bytes' ? bytes.slice().buffer : bytes
    }
    if (item.__stage !== undefined) throw TypeError('Send plain data to a plugin panel.')
    return Object.fromEntries(
      Object.entries(item)
        .filter(([k]) => !badKey(k))
        .map(([k, val]) => [k, this.panelData(val, depth + 1)])
    )
  }
  private stage(key: string, args: unknown[], op: string) {
    const { graph, state } = this.store
    if (key === 'currentSlide') {
      const id = this.current
      return id && graph.getNode(id) ? this.api.getNodeById(id) : null
    }
    if (op === 'get') return this.stage
    if (key === 'placeMedia' || key === 'setMedia' || key === 'getMediaInputs') {
      if (key === 'placeMedia' && ++this.added > 5000) throw RangeError('Too many media layers.')
      return this.bindings.invoke(this.api, this.current, key, args)
    }
    if (slideApiKeys.has(key)) {
      return slideCall(this.store, this.api, this.current, key, args, (count) => {
        this.added += count
        if (this.added > 12000) throw RangeError('Too many generated layers in one operation.')
      })
    }
    if (key === 'getSelectedSlides') {
      const ids = new Set(
        [...state.selectedIds].map((id) => graph.closest(id, (n) => n.type === 'SLIDE')?.id)
      )
      return slideRows(graph, state.currentPageId)
        .flat()
        .filter((s) => ids.has(s.id))
        .map((s) => this.api.getNodeById(s.id))
    }
    const slide = graph.getNode(checkedNode(args[0]).id)
    const settings = slide && slideSettings(slide)
    if (!slide || !settings) throw TypeError('Expected a slide.')
    if (key === 'setCurrentSlide') {
      this.focus = this.current = slide.id
      return
    }
    if (key === 'getNotes') return settings.notes
    if (key === 'setNotes') {
      if (slide.locked) throw Error('Slide is locked.')
      graph.updateNode(slide.id, { slide: { ...settings, notes: requireString(args[1], 250000) } })
    }
  }
  targetSlide(id: string) {
    const graph = this.store.graph
    const target = graph.getNode(id)
    if (
      target?.type !== 'SLIDE' ||
      target.locked ||
      graph.pageOf(id) !== this.store.state.currentPageId
    )
      throw TypeError('Invalid drop destination.')
    this.current = id
  }
  openListener() {
    if (!this.panel && this.listeners.has('drop') && !this.closed && !this.startup.query) {
      this.panel = {
        revision: ++this.revision,
        html: '',
        visible: true,
        listener: true,
        width: 288,
        height: 152,
        title: this.plugin.name
      }
      this.sink.panel(this.panel)
    }
  }
  private ui(key: string, args: unknown[]) {
    const [first, second] = args
    if (this.startup.query) {
      if (key === 'suggest' && this.startup.result) {
        fillResult(this.startup.result, first, second)
        return
      }
      if (!['log', 'close', 'listen', 'read', 'keys', 'wait'].includes(key))
        throw Error('This API is unavailable while entering parameters.')
    }
    if (key === 'log' || key === 'close') {
      if (first !== undefined) this.sink.log(requireString(first, 65536).slice(0, 2500))
      if (key === 'close') this.closed = true
      return
    }
    if (key === 'post') {
      this.sink.post(this.panelData(first))
      return
    }
    if (key === 'consume') {
      this.dropConsumed = true
      return
    }
    if (key === 'decodeUTF8') {
      const bytes = this.panelData(first)
      if (!(bytes instanceof Uint8Array)) throw TypeError('Expected a byte array.')
      return new TextDecoder().decode(bytes)
    }
    if (key === 'listen') {
      const name = requireString(first, 40)
      if (second) this.listeners.add(name)
      else this.listeners.delete(name)
      return
    }
    if (key === 'position') return this.sink.position()
    if (key === 'visibility' || key === 'move') {
      if (!this.panel) return
      if (key === 'visibility') this.panel = { ...this.panel, visible: !!first }
      else {
        if (
          typeof first !== 'number' ||
          typeof second !== 'number' ||
          !Number.isFinite(first + second)
        )
          throw TypeError('Expected window coordinates.')
        this.panel = { ...this.panel, x: Math.round(first), y: Math.round(second) }
      }
      this.sink.panel(this.panel)
      return
    }
    if (key === 'show' || key === 'resize') {
      if (key === 'resize' && !this.panel) return
      const config = v.safeParse(
        panelSize,
        key === 'show' ? (second ?? {}) : { width: first, height: second }
      )
      if (!config.success) throw TypeError('Invalid plugin window size.')
      const { width, height, title, visible, position } = config.output
      this.panel = {
        revision: key === 'show' ? ++this.revision : this.revision,
        visible: key === 'show' ? visible !== false : (this.panel?.visible ?? true),
        x: position?.x ?? (key === 'resize' ? this.panel?.x : undefined),
        y: position?.y ?? (key === 'resize' ? this.panel?.y : undefined),
        html:
          key === 'show'
            ? preparePanel(
                requireString(first, 2_000_000),
                config.output.themeColors
                  ? this.store.state.theme === 'dark'
                    ? 'dark'
                    : 'light'
                  : undefined
              )
            : (this.panel?.html ?? ''),
        width: restrictedSize(width, 320, 120, 1600),
        height: restrictedSize(height, 240, 64, 1200),
        title: (title ?? this.panel?.title ?? this.plugin.name).slice(0, 120)
      }
      this.sink.panel(this.panel)
      return
    }
    if (key === 'hide') {
      this.panel = null
      this.sink.panel(null)
      return
    }
    if (key === 'interval' || key === 'cancelInterval') {
      if (typeof first !== 'number' || !Number.isSafeInteger(first))
        throw TypeError('Expected a timer ID.')
      clearInterval(this.intervals.get(first))
      this.intervals.delete(first)
      if (key === 'interval') {
        if (!this.panel || this.intervals.size >= 16)
          throw Error('Use up to 16 intervals with an open plugin panel.')
        if (typeof second !== 'number' || second < 0 || second > 86400000)
          throw RangeError('Invalid interval.')
        this.listeners.add('timer')
        this.intervals.set(
          first,
          setInterval(
            () => {
              if (!this.signal.aborted && !this.closed && this.panel) this.sink.timer?.(first)
            },
            Math.max(32, second)
          )
        )
      }
      return
    }
    if (key === 'wait') {
      if (typeof first !== 'number' || first > 5000 || first < 0) throw RangeError('Invalid delay.')
      return new Promise<void>((resolve) => setTimeout(resolve, first))
    }
    if (key === 'keys') return [...this.storage.keys()]
    const name = requireString(first, 1024)
    if (key === 'read') return this.storage.get(name)
    if (key === 'delete') {
      this.storage.delete(name)
      this.dirty = true
      return
    }
    if (key === 'write') {
      const next = requireString(second, 500_000)
      const size = [...this.storage].reduce(
        (n, [k, value]) => n + (k === name ? 0 : k.length + value.length),
        name.length + next.length
      )
      if (size > 500_000 || this.storage.size >= 5000)
        throw RangeError('Plugin storage limit reached.')
      this.storage.set(name, next)
      this.dirty = true
      return
    }
    throw TypeError('Unsupported request.')
  }
  private invoke([op, ref, key, raw]: v.InferOutput<typeof packet>): unknown {
    if (this.closed) throw Error('Plugin has closed.')
    if (this.startup.review) {
      if (op === 'host' && key === 'review') return this.startup.review.accept(raw[0])
      if (op !== 'host' || !['log', 'close', 'listen'].includes(key))
        throw Error('Text review only receives the provided text.')
    }
    if (op === 'host') return this.ui(key, raw)
    const contact = this.contacts[ref]
    if (!contact || badKey(key)) throw TypeError('Invalid member.')
    const { target, kind } = contact
    const allowed = kind === 'api' ? apiKeys : kind === 'stage' ? stageKeys : members
    if (!allowed.has(key) && !(kind === 'stage' && slideApiKeys.has(key))) {
      if (op === 'get') return undefined
      throw TypeError('Unsupported property: ' + key)
    }
    if (
      this.startup.query &&
      (op === 'set' ||
        (op === 'call' &&
          !/^(?:get|find|list|base64|rgb|solidPaint|normalizeMarkdown|markdownToRichText)/.test(
            key
          )))
    )
      throw Error('Cannot modify the document while requesting parameter suggestions.')
    const args = raw.map((x) => this.unpack(x))
    if (kind === 'stage') return this.stage(key, args, op)
    if (this.plugin.design && this.current) {
      const slide = this.api.getNodeById(this.current)
      if (slide?.type === 'SLIDE') {
        if (
          target === this.api.currentPage &&
          op === 'call' &&
          (key === 'appendChild' || key === 'insertChild')
        ) {
          if (slide.locked) throw Error('Slide is locked.')
          const layer = checkedNode(key === 'appendChild' ? args[0] : args[1])
          if (key === 'appendChild') slide.appendChild(layer)
          else {
            if (typeof args[0] !== 'number' || !Number.isSafeInteger(args[0]))
              throw TypeError('Expected a layer index.')
            slide.insertChild(args[0], layer)
          }
          return
        }
        if (target === this.api.viewport && op === 'get') {
          if (key === 'center') return { x: slide.width / 2, y: slide.height / 2 }
          if (key === 'bounds') return { x: 0, y: 0, width: slide.width, height: slide.height }
        }
      }
    }
    if (op === 'get')
      return kind === 'api' && key === 'createVideoAsync'
        ? this.bindings.video
        : Reflect.get(target, key)
    if (op === 'set') {
      if (!writable.has(key) || kind === 'api' || !(key in target))
        throw TypeError('Cannot set ' + key)
      if (key === 'selection') {
        if (target !== this.api.currentPage || !Array.isArray(args[0]))
          throw TypeError('Expected a list of nodes.')
        args[0].forEach(checkedNode)
        this.changedSelection = true
      }
      const mediaNode = key === 'fills' && target instanceof FigmaNodeProxy ? target : undefined
      const previous = mediaNode ? this.store.graph.getNode(mediaNode.id) : undefined
      const snapshot = previous && { ...previous }
      if (!Reflect.set(target, key, args[0])) throw TypeError('Cannot set ' + key)
      if (mediaNode) this.bindings.bindFills(mediaNode, snapshot)
      return true
    }
    if (kind === 'api' && key === 'setCurrentPageAsync') {
      if (checkedNode(args[0]).id !== this.store.state.currentPageId)
        throw TypeError('Page changes are restricted to the active presentation.')
      return this.api.setCurrentPageAsync(this.api.currentPage)
    }
    if (kind === 'api' && key === 'createVideoAsync')
      return this.bindings.video(args[0], this.signal)
    if (kind === 'api' && key === 'createImageAsync') {
      const value = requireString(args[0], MAX_PAYLOAD)
      const match = /^data:image\/(?:png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i.exec(value)
      if (!match) throw Error('This plugin is offline. Use a base64 image or a Stage media input.')
      return Promise.resolve(this.api.createImage(this.api.base64Decode(match[1])))
    }
    let method = key
    if (
      kind === 'node' &&
      (key === 'getPluginData' || key === 'setPluginData' || key === 'getPluginDataKeys')
    ) {
      args.unshift(this.namespace)
      method = key.replace('PluginData', 'SharedPluginData')
    } else if (
      key.includes('SharedPluginData') &&
      requireString(args[0], 128).startsWith('stage-')
    ) {
      throw TypeError('Reserved namespace.')
    }
    const fn: unknown = Reflect.get(target, method)
    if (typeof fn !== 'function') throw TypeError('Unsupported method: ' + key)
    if (key === 'appendChild' || key === 'insertChild')
      checkedNode(args[key === 'appendChild' ? 0 : 1])
    if (
      key === 'remove' &&
      target instanceof FigmaNodeProxy &&
      ['DOCUMENT', 'PAGE', 'SLIDE_GRID'].includes(target.type)
    )
      throw Error('Cannot remove the document.')
    if ((key === 'clone' || key.startsWith('create')) && ++this.added > 5000)
      throw RangeError('Too many layers in one operation.')
    const result: unknown = Reflect.apply(fn, target, args)
    if (kind === 'api' && result instanceof FigmaNodeProxy) {
      if (key === 'createSlide') this.focus = this.current = result.id
      if (createLayers.has(key) && this.current) {
        const parent = this.api.getNodeById(this.current)
        if (parent && parent.type === 'SLIDE' && !parent.locked) parent.appendChild(result)
      }
    }
    return result
  }
  private encode(value: unknown) {
    const encoded = JSON.stringify({ value: this.pack(value) })
    this.bytes += encoded.length
    if (encoded.length > MAX_PAYLOAD || this.bytes > 48 * 1024 * 1024)
      throw RangeError('Plugin data limit reached.')
    return encoded
  }
  dispatch(input: string) {
    try {
      this.signal.throwIfAborted()
      this.bytes += input.length
      if (++this.calls > 75_000 || this.bytes > 48 * 1024 * 1024)
        throw RangeError('Plugin call limit reached.')
      const result = v.safeParse(packet, input)
      if (!result.success) throw TypeError('Invalid message.')
      const output = this.invoke(result.output)
      if (!(output instanceof Promise)) return this.encode(output)
      const ticket = ++this.serial
      const data = output
        .then((value) => ({ ticket, packet: this.encode(value) }))
        .catch((error) => ({ ticket, packet: JSON.stringify({ error: errorMessage(error) }) }))
      this.pending.add(data)
      if (this.pending.size > 1000) throw RangeError('Too many concurrent operations.')
      return JSON.stringify({ ticket })
    } catch (error) {
      return JSON.stringify({ error: errorMessage(error).slice(0, 2048) })
    }
  }
  finish() {
    const { state, graph } = this.store
    flushPendingLayout(graph)
    const selected = this.api.currentPage.selection
      .filter((n) => !n.removed && graph.getNode(n.id))
      .map((n) => n.id)
    const slide =
      this.changedSelection && selected[0]
        ? graph.closest(selected[0], (n) => n.type === 'SLIDE')?.id
        : undefined
    const desired = slide ?? this.focus
    if (desired && graph.getNode(desired) && state.focusedSlideId) this.store.focusSlide(desired)
    if (this.changedSelection) this.store.select(selected)
    if (this.dirty) {
      localStorage.setItem(this.storageName, JSON.stringify([...this.storage]))
      this.dirty = false
    }
  }
}

export function timeoutMessage() {
  return messageStores.plugins.get().timeout
}
