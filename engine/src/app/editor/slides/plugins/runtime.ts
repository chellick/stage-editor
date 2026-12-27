import variant from '@jitl/quickjs-wasmfile-release-sync'
import wasmUrl from '@jitl/quickjs-wasmfile-release-sync/wasm?url'
import {
  newQuickJSWASMModuleFromVariant,
  newVariant,
  type QuickJSWASMModule,
  type QuickJSHandle,
  type QuickJSContext
} from 'quickjs-emscripten-core'

import { resolveEditorProfile } from '@open-pencil/core'
import { locale } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/active-store'

import { PluginBridge, timeoutMessage } from './bridge'
import { pluginCode } from './compile'
import guest from './guest.js?raw'
import {
  uiFiles,
  type Plugin,
  type PluginRun,
  type PluginEvent,
  type PluginSink
} from './interface'
import type { Startup, InputQuery, InputResult } from './parameters'

let module: Promise<QuickJSWASMModule> | undefined
function load() {
  module ??= newQuickJSWASMModuleFromVariant(
    newVariant(variant, {
      wasmBinary: async () => {
        const result = await fetch(wasmUrl)
        if (!result.ok) throw Error('Cannot open QuickJS')
        return result.arrayBuffer()
      }
    })
  ).catch((error) => {
    module = undefined
    throw error
  })
  return module
}
const CPU = 1200
const MAX_ELAPSED = 12000

/** The VM is retained for a visible HTML panel. Each script or panel event is a separate
 * transaction. A thrown error, timeout, cancellation or rejected promise rolls it back. */
export async function makePlugin(
  store: EditorStore,
  plugin: Plugin,
  sink: PluginSink,
  startup: Startup = {}
): Promise<PluginRun> {
  const [lib, code] = await Promise.all([load(), pluginCode(plugin)])
  const readOnly = !!(startup.review || startup.query)
  const cancel = new AbortController()
  const host = new PluginBridge(store, plugin, sink, cancel.signal, startup)
  const vm = lib.newContext()
  const rt = vm.runtime
  rt.setMemoryLimit(48 * 1024 * 1024)
  rt.setMaxStackSize(512 * 1024)
  let runner: QuickJSHandle | undefined
  let deadline = performance.now() + CPU
  let timedOut = false
  let busy = false
  let disposed = false
  function interrupted() {
    if (performance.now() > deadline) timedOut = true
    return timedOut || cancel.signal.aborted
  }
  rt.setInterruptHandler(interrupted)
  function checkTime() {
    cancel.signal.throwIfAborted()
    if (interrupted()) throw Error(timeoutMessage())
  }
  function failed(handle: QuickJSHandle): never {
    try {
      checkTime()
      const err: unknown = vm.dump(handle)
      if (typeof err === 'object' && err && 'message' in err) {
        const location =
          'stack' in err
            ? String(err.stack)
                .split('\n')
                .find((line) => line.includes('code.js'))
            : ''
        throw Error(String(err.message) + (location ? ' · ' + location.trim() : ''))
      }
      throw Error(String(err))
    } finally {
      handle.dispose()
    }
  }
  function unwrap(result: ReturnType<QuickJSContext['evalCode']>) {
    if (result.error) failed(result.error)
    return result.value
  }
  function runMethod(key: string, ...params: (number | string)[]) {
    if (!runner) throw Error('Missing plugin context')
    const values = params.map((v) => (typeof v === 'string' ? vm.newString(v) : vm.newNumber(v)))
    try {
      return unwrap(vm.callMethod(runner, key, values))
    } finally {
      for (const h of values) h.dispose()
    }
  }
  function initialize() {
    const init = unwrap(vm.evalCode(guest, 'stage-api.js'))
    const rpc = vm.newFunction('dispatch', (input) => {
      if (interrupted()) throw Error(timeoutMessage())
      if (vm.typeof(input) !== 'string') throw TypeError('Invalid request.')
      return vm.newString(host.dispatch(vm.getString(input)))
    })
    const config = vm.newString(
      JSON.stringify({
        id: plugin.id,
        design: !!plugin.design,
        figjam: !!plugin.figjam,
        query: !!startup.query,
        locale: locale.get(),
        command: plugin.command,
        html: plugin.html,
        files: uiFiles(plugin)
      })
    )
    const parse = unwrap(vm.evalCode('JSON.parse'))
    try {
      const data = unwrap(vm.callFunction(parse, vm.undefined, config))
      try {
        runner = unwrap(vm.callFunction(init, vm.undefined, rpc, data))
      } finally {
        data.dispose()
      }
    } finally {
      init.dispose()
      rpc.dispose()
      parse.dispose()
      config.dispose()
    }
  }
  async function complete(result: QuickJSHandle) {
    const end = performance.now() + MAX_ELAPSED
    let timeout: ReturnType<typeof setTimeout> | undefined
    const limit = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(Error(timeoutMessage())), MAX_ELAPSED)
    })
    const abort = () => {
      clearTimeout(timeout)
    }
    try {
      while (true) {
        checkTime()
        while (rt.hasPendingJob()) {
          const jobs = rt.executePendingJobs(100)
          if (jobs.error) failed(jobs.error)
          checkTime()
        }
        if (!host.pending.size) break
        const before = performance.now()
        const jobs = [...host.pending]
        host.pending.clear()
        const replies = await Promise.race([Promise.all(jobs), limit])
        deadline = Math.min(end, deadline + performance.now() - before)
        checkTime()
        for (const { ticket, packet } of replies) runMethod('deliver', ticket, packet).dispose()
      }
      const state = vm.getPromiseState(result)
      if (state.type === 'rejected') failed(state.error)
      if (state.type === 'pending') throw Error('The plugin is waiting for an unresolved promise.')
      if (!state.notAPromise) state.value.dispose()
      runMethod('check').dispose()
    } finally {
      abort()
      result.dispose()
    }
  }
  function dispose() {
    if (disposed || busy) return
    disposed = true
    cancel.abort()
    runner?.dispose()
    vm.dispose()
  }
  async function step(type: 'start' | 'message' | PluginEvent, data?: unknown) {
    if (busy || disposed || host.closed) return
    const graph = store.graph
    const oldFocus = store.state.focusedSlideId
    const selection = [...store.state.selectedIds]
    busy = true
    let success = false
    try {
      const profile = resolveEditorProfile(store.state)
      if (!profile.edits || profile.layerEdits !== 'all' || store.state.presentation)
        throw Error('Document is read-only.')
      const apply = async () => {
        deadline = performance.now() + CPU
        host.begin()
        if (type === 'start') {
          initialize()
          const source = '(async function () {\n' + code + '\n})()'
          await complete(unwrap(vm.evalCode(source, 'code.js')))
          if (!host.closed) {
            const payload = startup.review?.texts ??
              startup.query ?? { command: plugin.command ?? '', parameters: startup.parameters }
            const event = startup.review ? 'textreview' : startup.query ? 'input' : 'run'
            await complete(runMethod('event', event, JSON.stringify(payload)))
          }
        } else {
          if (type === 'drop') {
            host.dropConsumed = false
            if (
              typeof data === 'object' &&
              data &&
              'slide' in data &&
              typeof data.slide === 'string'
            )
              host.targetSlide(data.slide)
          }
          const json = JSON.stringify(data ?? null, (_key, value: unknown) => {
            if ((type !== 'message' && type !== 'drop') || !value || typeof value !== 'object')
              return value
            if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
              if (value.byteLength > 4_000_000)
                throw RangeError('Image exceeds the plugin message limit.')
              return {
                __stageBinary: host.api.base64Encode(new Uint8Array(value)),
                buffer: value instanceof ArrayBuffer
              }
            }
            if ('__stageBinary' in value) throw TypeError('Reserved field in a plugin message.')
            return value
          })
          if (
            !json ||
            json.length > (type === 'message' || type === 'drop' ? 6 * 1024 * 1024 : 1_000_000)
          )
            throw Error('Invalid plugin UI message.')
          await complete(runMethod('event', type, json))
        }
        checkTime()
        if (!readOnly) {
          host.finish()
          if (type === 'start') host.openListener()
        }
      }
      if (readOnly) await apply()
      else await store.recordEditAsync({ label: plugin.name, selection: 'restore' }, apply)
      success = true
    } catch (error) {
      if (!readOnly && store.graph === graph) {
        const focus = store.state.focusedSlideId
        if (focus !== oldFocus)
          store.focusSlide(oldFocus && graph.getNode(oldFocus) ? oldFocus : null)
        store.select(selection.filter((id) => graph.getNode(id)))
      }
      throw error
    } finally {
      busy = false
      if (!success || host.closed || !host.panel || cancel.signal.aborted) dispose()
      if (!readOnly) store.requestRender()
    }
  }
  return {
    get closed() {
      return disposed || host.closed
    },
    get dropConsumed() {
      return host.dropConsumed
    },
    start: () => step('start'),
    send: (message) => step('message', message),
    listens: (type) => host.listeners.has(type),
    notify: (type, value) => (host.listeners.has(type) ? step(type, value) : Promise.resolve()),
    close: () => {
      cancel.abort()
      dispose()
    }
  }
}

/** Queries run in a fresh read-only VM. No writes, windows or network requests
 * are available to code providing suggestions. */
export async function suggestions(
  store: EditorStore,
  script: Plugin,
  query: InputQuery,
  signal: AbortSignal
) {
  const result: InputResult = { choices: [] }
  const run = await makePlugin(
    store,
    script,
    {
      log: () => {},
      post: () => {},
      panel: () => {},
      position: () => null
    },
    { query, result }
  )
  const stop = () => run.close()
  try {
    signal.addEventListener('abort', stop, { once: true })
    signal.throwIfAborted()
    await run.start()
    signal.throwIfAborted()
    return result
  } finally {
    signal.removeEventListener('abort', stop)
    run.close()
  }
}
