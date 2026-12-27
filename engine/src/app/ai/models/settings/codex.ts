import { computed, onMounted, ref } from 'vue'

import { profileModelID } from '@/app/ai/models/language-model'
import { isStageCodex, STAGE_CODEX_PROVIDER } from '@/app/ai/models/native-codex'
import {
  aiModelSettings,
  createModelProfileDraft,
  designModelProfile,
  designProviderID,
  modelConnection,
  saveModelProfileDraft,
  setModelRoleAssignment
} from '@/app/ai/models/store'
import { useStageCodex } from '@/app/stage/codex'

/** In a profile editor the choice is only a draft. In setup it takes effect on confirmation. */
export function useCodexSettings(mode: 'settings' | 'profile' | 'setup') {
  const codex = useStageCodex()
  const pending = ref<string>()
  const active = computed(() =>
    isStageCodex(designProviderID.value) ? designModelProfile.value : null
  )
  const model = computed(
    () => pending.value ?? (active.value ? profileModelID(active.value) : codex.selected.value)
  )

  function choose(id: string) {
    if (mode === 'settings' && active.value) {
      codex.setModel(id)
      return
    }
    pending.value = id
  }

  function activate() {
    const id = model.value
    if (active.value) {
      codex.setModel(id)
    } else {
      const match = aiModelSettings.value.models.find(
        (profile) =>
          isStageCodex(modelConnection(profile.connectionId)?.providerID) &&
          profileModelID(profile) === id
      )
      const profile =
        match ??
        saveModelProfileDraft({
          ...createModelProfileDraft(),
          providerID: STAGE_CODEX_PROVIDER,
          name: id ? 'Codex · ' + id : 'Codex',
          modelID: id,
          customAPIType: 'completions',
          customBaseURL: '',
          sourceConnectionId: null,
          cloudWorkspaceId: undefined,
          capabilities: ['tools', 'vision']
        })
      setModelRoleAssignment('design', profile.id)
    }
    pending.value = undefined
  }
  onMounted(() => {
    void codex.refresh()
  })
  return { ...codex, active, model, choose, activate }
}
