<script setup lang="ts">
import {useMessages} from '@open-pencil/vue/i18n'
import {activeEditing,stopEditing} from '@/app/stage/editing'
import LeftRoomNotice from './LeftRoomNotice.vue'
import RoomScreen from './RoomScreen.vue'
import { useRoomActions } from './useRoomActions'

/** The active room tab's screen while its document is on the way, or the note after leaving. */
const t=useMessages('lanEditing')
const room = useRoomActions()
</script>

<template>
  <div v-if="activeEditing&&room.pendingStatus.value" class="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-panel text-sm text-surface" data-test-id="editing-loading">
    <icon-lucide-loader-circle class="size-5 animate-spin text-muted"/>
    {{t.loadingDocument}}
    <button type="button" class="rounded-md border border-border px-3 py-2 text-xs hover:bg-hover" @click="stopEditing">{{t.cancel}}</button>
  </div>
  <RoomScreen
    v-else-if="room.pendingStatus.value"
    :status="room.pendingStatus.value"
    :sender="room.sender.value"
    :others-waiting="room.othersWaiting.value"
    :name="room.state.value.localName"
    :link="room.shareLink.value"
    :desktop-link="room.desktopLink.value"
    :downloadURL="room.downloadURL.value"
    @leave="room.leave"
    @rename="room.rename"
  />
  <LeftRoomNotice v-else-if="room.leftRoom.value" @dismiss="room.dismissLeftRoomNote" />
</template>
