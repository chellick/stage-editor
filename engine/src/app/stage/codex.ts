import { ref } from 'vue'

import type { GPTError, GPTStatus } from '@/app/editor/slides/outline/gpt'
import { stageHost } from '@/app/stage/host'

export type CodexRun = {
  id: string
  model: string
  input: string
  tools: string[]
  images: { mediaType: string; data: string }[]
}
export type CodexResult =
  | { error: GPTError }
  | { text: string; calls: { name: string; arguments: string }[] }

const status = ref<GPTStatus | 'checking'>('checking')
const models = ref<{ id: string; name: string }[]>([])
const key = 'stage-codex-model'
function saved() {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
const selected = ref(saved())
function setModel(id: string) {
  selected.value = id
  try {
    localStorage.setItem(key, id)
  } catch {
    /* The current session can still use the selection. */
  }
}

let pending: Promise<void> | undefined
function refresh() {
  if (!pending) {
    status.value = 'checking'
    pending = (async () => {
      try {
        status.value = (await stageHost?.gptStatus()) ?? 'missing'
      } catch {
        status.value = 'missing'
      }
      if (status.value !== 'ready' || !stageHost) {
        models.value = []
        return
      }
      try {
        models.value = await stageHost.codexModels()
      } catch {
        models.value = []
      }
    })().finally(() => {
      pending = undefined
    })
  }
  return pending
}
export function useStageCodex() {
  return { status, models, selected, refresh, setModel }
}
