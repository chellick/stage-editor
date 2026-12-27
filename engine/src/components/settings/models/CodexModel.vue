<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { STAGE_CODEX_PROVIDER } from '@/app/ai/models/native-codex'
import { useCodexSettings } from '@/app/ai/models/settings/codex'
import ProviderLogo from '@/components/settings/provider/ProviderLogo.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

const { mode, modelValue = '' } = defineProps<{
  mode: 'settings' | 'profile' | 'setup'
  modelValue?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [id: string]; activated: []; edit: [id: string] }>()
const ai = useMessages('ai')
const common = useMessages('common')
const panels = useMessages('panels')
const labels = useMessages('codexModel')
const { status, models, refresh, active, model, choose, activate } = useCodexSettings(mode)
const automatic = '__codex_default__'
const value = computed(() => (mode === 'profile' ? modelValue : model.value))
const options = computed(() => {
  const list = models.value.map(({ id, name }) => ({ value: id, label: name || id }))
  // Keep the stored choice visible when the CLI is unavailable or its catalog has changed.
  if (value.value && !list.some((entry) => entry.value === value.value)) {
    list.push({ value: value.value, label: value.value })
  }
  return [{ value: automatic, label: labels.value.defaultModel }, ...list]
})
function update(raw: string) {
  const id = raw === automatic ? '' : raw
  if (mode === 'profile') emit('update:modelValue', id)
  else choose(id)
}
function confirm() {
  activate()
  emit('activated')
}
</script>

<template>
  <div
    class="flex flex-col gap-1.5"
    :class="mode !== 'profile' && 'rounded-lg border border-border p-2'"
    data-test-id="codex-settings"
    :data-state="status"
  >
    <div class="flex flex-wrap items-center gap-1.5">
      <Tip v-if="mode === 'settings' && active" as-child :label="ai.editModel">
        <button
          type="button"
          :data-model-id="active.id"
          :aria-label="ai.editModel + ' · ' + active.name"
          class="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-xs font-medium hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"
          @click="emit('edit', active.id)"
        >
          <ProviderLogo :provider="STAGE_CODEX_PROVIDER" />
          <span class="truncate">{{ active.name }}</span>
          <icon-lucide-pencil aria-hidden="true" class="size-3 shrink-0 text-muted" /></button
      ></Tip>
      <span v-else-if="mode === 'profile'" class="flex-1 text-xs">{{ ai.modelConfiguration }}</span>
      <span v-else class="flex flex-1 items-center gap-2 ps-1.5 text-xs font-medium">
        <ProviderLogo :provider="STAGE_CODEX_PROVIDER" />Codex
      </span>
      <Tip :label="!value ? labels.defaultModel : undefined">
        <AppSelect
          :model-value="value || automatic"
          :label="labels.model"
          :display-label="!value ? panels.auto : undefined"
          :options="options"
          size="sm"
          :ui="{ trigger: 'w-48 max-w-full' }"
          data-test-id="codex-model"
          @update:model-value="update"
      /></Tip>
      <IconButton
        data-test-id="codex-refresh"
        :label="labels[status] + ' · ' + labels.refresh"
        :disabled="status === 'checking'"
        class="group"
        @click="refresh"
      >
        <span
          class="size-2 rounded-full bg-warning data-[state=checking]:hidden data-[state=ready]:bg-success group-hover:hidden group-focus-visible:hidden"
          :data-state="status"
        />
        <icon-lucide-refresh-cw
          class="hidden size-3.5 data-[state=checking]:block data-[state=checking]:animate-spin group-hover:block group-focus-visible:block"
          :data-state="status"
        />
      </IconButton>
      <Tip v-if="mode === 'setup' || (mode === 'settings' && !active)" :label="labels.activate">
        <AppButton
          type="button"
          color="primary"
          variant="solid"
          data-test-id="codex-activate"
          :aria-label="labels.activate"
          :disabled="status !== 'ready'"
          @click="confirm"
          >{{ common.apply }}</AppButton
        ></Tip
      >
    </div>
    <p
      v-if="status === 'login' || status === 'missing'"
      role="status"
      class="px-1.5 text-2xs leading-relaxed text-warning"
    >
      {{ labels[status] }}
    </p>
  </div>
</template>
