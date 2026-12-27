<script setup lang="ts">
import {useMessages} from '@open-pencil/vue/i18n'
import {PositionControlsRoot} from '@open-pencil/vue/primitives/PositionControls'
import AlignmentActionsMenu from '@/components/properties/AlignmentActionsMenu.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
const p=useMessages('panels')
const button='h-6 w-[1.875rem] rounded-md'
</script>
<template>
  <PositionControlsRoot v-slot="{actions}">
    <div role="toolbar" dir="ltr" :aria-label="p.position" class="flex h-[41px] shrink-0 items-center justify-between border-b border-border px-2" data-test-id="slide-alignment">
      <div class="flex gap-px">
        <IconButton :label="p.alignLeft" :class="button" data-align-slide="left" @click="actions.align('horizontal','min')"><icon-lucide-align-start-vertical class="size-3.5"/></IconButton>
        <IconButton :label="p.alignCenterHorizontally" :class="button" data-align-slide="center" @click="actions.align('horizontal','center')"><icon-lucide-align-center-vertical class="size-3.5"/></IconButton>
        <IconButton :label="p.alignRight" :class="button" data-align-slide="right" @click="actions.align('horizontal','max')"><icon-lucide-align-end-vertical class="size-3.5"/></IconButton>
      </div>
      <div class="flex gap-px">
        <IconButton :label="p.alignTop" :class="button" data-align-slide="top" @click="actions.align('vertical','min')"><icon-lucide-align-start-horizontal class="size-3.5"/></IconButton>
        <IconButton :label="p.alignCenterVertically" :class="button" data-align-slide="middle" @click="actions.align('vertical','center')"><icon-lucide-align-center-horizontal class="size-3.5"/></IconButton>
        <IconButton :label="p.alignBottom" :class="button" data-align-slide="bottom" @click="actions.align('vertical','max')"><icon-lucide-align-end-horizontal class="size-3.5"/></IconButton>
      </div>
      <AlignmentActionsMenu/>
    </div>
  </PositionControlsRoot>
</template>
