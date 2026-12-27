import { computed, watch, type Ref } from 'vue'

import { profileModelID } from '@/app/ai/models/language-model'
import { readLegacyAIModelStorage } from '@/app/ai/models/storage'
import type { AIModelProfile, AIModelSettings } from '@/app/ai/models/types'
import { useStageCodex } from '@/app/stage/codex'
import { stageHost } from '@/app/stage/host'

export const STAGE_CODEX_PROVIDER = 'acp:codex'

/** In Stage only this agent runs through the native host, without a Tauri process or ACP bridge. */
export function isStageCodex(providerID: string | undefined): boolean {
  return Boolean(stageHost && providerID === STAGE_CODEX_PROVIDER)
}

export function stageCodexDefaults(maxOutputTokens: number): AIModelSettings | null {
  if (
    !stageHost ||
    readLegacyAIModelStorage('ai-provider') ||
    readLegacyAIModelStorage('ai-model') ||
    readLegacyAIModelStorage('ai-custom-model') ||
    readLegacyAIModelStorage('ai-base-url')
  ) {
    return null
  }
  // An untouched Stage installation starts with a real Design profile. Older installations
  // keep their explicit connections and assignments, including legacy single-model settings.
  const connectionId = 'connection-stage-codex'
  const id = 'model-stage-codex'
  return {
    version: 1,
    connections: [
      {
        id: connectionId,
        credentialProfileId: connectionId,
        providerID: STAGE_CODEX_PROVIDER,
        customBaseURL: '',
        customAPIType: 'completions'
      }
    ],
    models: [
      {
        id,
        connectionId,
        name: 'Codex',
        modelID: useStageCodex().selected.value,
        customModelID: '',
        capabilities: ['tools', 'vision'],
        thinkingLevel: 'default',
        maxOutputTokens
      }
    ],
    assignments: { design: id, review: 'design', fast: 'design', vision: 'design' }
  }
}

// Keep the slide assistant and the active Design profile in sync. Inactive profiles
// (including other Codex presets) keep their independent choices.
export function syncStageCodex(
  providerID: Readonly<Ref<string>>,
  profileRef: Readonly<Ref<AIModelProfile | null>>
): void {
  if (!stageHost) return
  const { selected, setModel } = useStageCodex()
  const current = computed(() => (isStageCodex(providerID.value) ? profileRef.value : null))
  watch(
    () => (current.value ? profileModelID(current.value) : null),
    (id) => {
      if (id !== null && id !== selected.value) setModel(id)
    },
    { immediate: true }
  )
  watch(selected, (id) => {
    const profile = current.value
    if (!profile || profileModelID(profile) === id) return
    profile.customModelID = ''
    profile.modelID = id
  })
}
