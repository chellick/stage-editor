<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { stageHost, type StageAccess } from '@/app/stage/host'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

const stage = useMessages('stage')
const access = ref<StageAccess>()
const busy = ref(false)
async function update(enabled?: boolean) {
  if (!stageHost || busy.value) return
  busy.value = true
  try {
    access.value = await (enabled === undefined
      ? stageHost.mcpStatus()
      : stageHost.mcpEnable(enabled))
  } catch {
    access.value = { enabled: false, problem: true }
  } finally {
    busy.value = false
  }
}
onMounted(() => update())
</script>

<template>
  <SettingsSection data-test-id="stage-mcp-settings">
    <template #title>{{ stage.stageBridge }}</template>
    <SettingsGroup v-if="access">
      <SettingsRow
        as="label"
        :label="stage.stageAccess"
        :description="access.problem ? stage.stageConnectionError : undefined"
      >
        <Tip :label="stage.stageAccessHint"
          ><AppSwitch
            :model-value="access.enabled"
            :label="stage.stageAccess"
            :disabled="busy || access.problem"
            data-test-id="stage-mcp-toggle"
            @update:model-value="update"
        /></Tip>
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
