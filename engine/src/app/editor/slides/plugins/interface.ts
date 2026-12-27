import type { ParameterConfig } from './parameters'
export interface PluginCommand extends ParameterConfig {
  name: string
  command: string
  group?: string
}
export interface Plugin extends ParameterConfig {
  id: string
  name: string
  license?: string
  design?: boolean
  figjam?: boolean
  textReview?: boolean
  typescript?: boolean
  code: string
  html: string
  command?: string
  commands?: PluginCommand[]
  primary?: string
  panels?: Record<string, string>
}
export function uiFiles(plugin: Plugin) {
  return { ...plugin.panels, [plugin.primary ?? 'main']: plugin.html }
}
export type PluginEvent =
  | 'selectionchange'
  | 'currentpagechange'
  | 'documentchange'
  | 'close'
  | 'timer'
  | 'drop'
  | 'textreview'
export type PluginPanel = {
  listener?: boolean
  html: string
  title: string
  width: number
  height: number
  visible: boolean
  revision: number
  x?: number
  y?: number
}
export type PluginSink = {
  log: (message: string) => void
  panel: (value: PluginPanel | null) => void
  post: (message: unknown) => void
  timer?: (id: number) => void
  position: () => { x: number; y: number; width: number; height: number } | null
}
export type PluginRun = {
  start: () => Promise<void>
  send: (value: unknown) => Promise<void>
  notify: (event: PluginEvent, value?: unknown) => Promise<void>
  listens: (event: PluginEvent) => boolean
  close: () => void
  readonly closed: boolean
  readonly dropConsumed: boolean
}
