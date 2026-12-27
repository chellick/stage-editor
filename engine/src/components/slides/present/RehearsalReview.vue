<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { rehearsalState, rehearsalTime, startRehearsal } from '@/app/editor/slides/rehearsal'
import { saveTimings, type Take } from '@/app/editor/slides/rehearsal/timing'
import NumberField from '@/components/inputs/NumberField.vue'
import { AppDialog } from '@/components/ui/dialog'
import theme from '@/theme/slides/rehearsal'

const store = useEditorStore()
const labels = useMessages('showTools')
const slides = useMessages('slides')
const common = useMessages('common')
const ui = tv(theme)()
const session = computed(() => {
  void store.state.sceneVersion
  return rehearsalState(store).value
})
const takes = ref<Take[]>([])
watch(
  session,
  (current) => {
    takes.value = current && !current.active ? current.takes : []
  },
  { immediate: true }
)
const open = computed({
  get: () => !!session.value && !session.value.active,
  set: (value: boolean) => {
    if (!value && !session.value?.active) rehearsalState(store).value = null
  }
})
const total = computed(() =>
  takes.value.reduce((sum, take) => sum + (take.include ? take.seconds : 0), 0)
)
function apply(reset = false) {
  saveTimings(
    store,
    reset ? labels.value.resetTimings : labels.value.rehearse,
    reset ? null : takes.value
  )
  open.value = false
}
</script>
<template>
  <AppDialog
    v-model:open="open"
    :heading="labels.review"
    :description="labels.reviewHint"
    :ui="{ body: 'max-h-[55vh] overflow-y-auto p-0', description: 'pt-1' }"
  >
    <div v-for="take in takes" :key="take.id" :class="ui.row()" data-test-id="rehearsal-take">
      <label :class="ui.name()">
        <input
          v-model="take.include"
          type="checkbox"
          :disabled="!take.complete"
          :class="ui.check()"
        />
        <span :class="ui.number()">{{ take.slide }}</span>
        <span class="truncate">{{ take.name || slides.slide }}</span>
      </label>
      <template v-if="take.complete">
        <span v-if="take.waits.size" :class="ui.cue()"
          >{{ take.waits.size }} · {{ slides.onClick }}</span
        >
        <div class="w-24">
          <NumberField
            :model-value="take.seconds"
            :min="take.minimum"
            :step="0.1"
            :sensitivity="0.01"
            suffix="s"
            :disabled="!take.include"
            :aria-label="slides.duration"
            @commit="(value) => (take.seconds = Math.max(take.minimum, value))"
          >
            <template #icon><icon-lucide-clock class="size-3.5" /></template>
          </NumberField>
        </div>
      </template>
      <span v-else :class="ui.cue()">{{ labels.unfinished }}</span>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-1 border-t border-border px-2 py-2">
      <button
        type="button"
        :class="ui.minor()"
        data-test-id="rehearsal-again"
        @click="startRehearsal(store)"
      >
        {{ labels.rehearse }}
      </button>
      <button
        v-if="session?.saved"
        type="button"
        :class="ui.minor()"
        data-test-id="rehearsal-reset"
        @click="apply(true)"
      >
        {{ labels.resetTimings }}
      </button>
    </div>
    <template #footer>
      <span class="me-auto text-xs text-muted tabular-nums">{{ rehearsalTime(total) }}</span>
      <button type="button" :class="ui.minor()" @click="open = false">{{ common.cancel }}</button>
      <button
        type="button"
        :class="ui.primary()"
        :disabled="!total"
        data-test-id="rehearsal-apply"
        @click="apply()"
      >
        {{ common.apply }}
      </button>
    </template>
  </AppDialog>
</template>
