<script setup lang="ts">
import { useElementSize, useFullscreen } from '@vueuse/core'
import { noop } from 'es-toolkit/function'
import { computed, onDeactivated, onMounted, onUnmounted, useTemplateRef, watch } from 'vue'

import { slideIslandRoots, type CanvasView, type EditorState } from '@open-pencil/core'
import { placeSlide } from '@open-pencil/core/present'
import { SlideIslands } from '@open-pencil/vue/canvas'
import { useCanvas } from '@open-pencil/vue/canvas/surface'
import { useMessages } from '@open-pencil/vue/i18n'
import { useOverlayOpen } from '@open-pencil/vue/lifecycle/overlays'

import { useEditorStore } from '@/app/editor/active-store'
import { usePresenterLink } from '@/app/editor/present/link'
import { useShow } from '@/app/editor/present/show'
import { useEngagement } from '@/app/editor/slides/audience/engagement'
import { useLivePresentation } from '@/app/editor/slides/live/presentation'
import { rehearsalState } from '@/app/editor/slides/rehearsal'
import { stageHost } from '@/app/stage/host'
import AudiencePanel from '@/components/slides/audience/AudiencePanel.vue'
import SlidesLiveOverlay from '@/components/slides/live/SlidesLiveOverlay.vue'
import MediaPreview from '@/components/slides/media/MediaPreview.vue'

import InkLayer from './controls/InkLayer.vue'
import RehearsalClock from './controls/RehearsalClock.vue'
import ShowTransport from './controls/ShowTransport.vue'
import PresentLinks from './PresentLinks.vue'

/**
 * A deck being presented, filling the screen: its own canvas draws the slide on show and the
 * motion between steps and slides. Keys and clicks move through the deck; Escape, or leaving full
 * screen, ends it.
 */
const store = useEditorStore()
const messages = useMessages('slides')
const root = useTemplateRef<HTMLElement>('root')
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvas')

const take = rehearsalState(store)
const status = computed(() => store.state.presentation)
// The editor also captures on window. Keep presentation navigation and
// focused prototype keys from deleting or nudging the selection behind it.
useOverlayOpen(() => !!status.value)
const { width, height } = useElementSize(root)

/**
 * Layers the build keeps off the slide for now, those it has not brought on and those it took
 * off: islands draw them transparent, as the canvas leaves them out, and stay live around them.
 */
const faded = computed(() => {
  void status.value?.played
  void status.value?.index
  return new Set(
    [...store.presentationScene().layers].flatMap(([id, frame]) =>
      frame.opacity === 0 ? [id] : []
    )
  )
})
/**
 * The slide on show's layers that hold controls, run as live islands while nothing moves, unless
 * the build keeps the whole layer off the slide. While a step or a transition moves, the canvas
 * draws them, so they move with the rest.
 */
const islands = computed(() => {
  const current = status.value
  const slideId = current?.slideIds[current.index]
  if (!current || current.moving || !slideId) return []
  const off = faded.value
  return slideIslandRoots(store.graph, slideId).flatMap((id) => {
    const node = store.graph.getNode(id)
    return node && !off.has(id) ? [{ id, x: node.x, y: node.y }] : []
  })
})
const islandIds = computed(() => new Set(islands.value.map((island) => island.id)))
const placement = computed(() => {
  const current = status.value
  const slide = current && store.graph.getNode(current.slideIds[current.index] ?? '')
  return slide
    ? placeSlide(slide.width, slide.height, width.value, height.value)
    : { x: 0, y: 0, scale: 1 }
})

const { pages, sync } = useLivePresentation()
const view: CanvasView = {
  id: 'present',
  scene: () => {
    const scene = store.presentationScene()
    const viewport = { width: width.value, height: height.value }
    scene.islands = sync(store.graph, store.state.sceneVersion, scene, viewport, islandIds.value)
    return scene
  }
}
/** The editor's state with this canvas's view; its pan and zoom go unused. */
const getRenderState = (): EditorState => ({ ...store.state, canvasView: view })

const show = useShow(store, root)
const { board, onPointerDown, onPointerUp } = show
const engagement = useEngagement()
usePresenterLink(store, show, engagement)

// The canvas sizes only itself: the editor's own viewport stays as it was.
const surface = useCanvas(canvasRef, store, {
  showRulers: false,
  getRenderState,
  onViewportResize: noop
})

const counter = computed(() =>
  status.value
    ? messages.value.presentedSlide({
        number: String(status.value.index + 1),
        total: String(status.value.slideIds.length)
      })
    : ''
)

const { isFullscreen, enter, exit } = useFullscreen(root)
let wasFullscreen = false
onMounted(() => {
  // A browser may refuse full screen; the deck then fills the window.
  enter().catch(noop)
  root.value?.focus()
})
watch(isFullscreen, (full) => {
  if (full) wasFullscreen = true
  else if (wasFullscreen) store.stopPresenting()
})
/**
 * The deck ends when another tab comes to the front, as the presenter window is told, rather than
 * coming back without the gesture full screen needs; leaving full screen first ends it too.
 */
function leave() {
  if (isFullscreen.value) exit().catch(noop)
  if (store.state.presentation) store.stopPresenting()
}
onUnmounted(leave)
onDeactivated(leave)
</script>

<template>
  <div
    ref="root"
    tabindex="-1"
    dir="ltr"
    role="application"
    :aria-label="counter"
    data-test-id="slides-presentation"
    class="fixed inset-0 z-50 touch-none bg-black outline-none"
    @pointerup="onPointerUp"
    @pointerdown="onPointerDown"
    @contextmenu.prevent
  >
    <canvas ref="canvas" class="block size-full" />
    <PresentLinks
      :surface="surface"
      :placement="placement"
      :faded="faded"
      @go="(index) => show.command({ type: 'slide', index })"
    />
    <MediaPreview :surface="surface" :placement="placement" :faded="faded" />
    <SlidesLiveOverlay :surface="surface" :placement="placement" :faded="faded" :pages="pages" />
    <SlideIslands
      v-if="islands.length > 0"
      :islands="islands"
      :faded="faded"
      :placement="placement"
      :revision="0"
    />
    <InkLayer
      v-if="board.strokes.length || board.tool !== 'pointer'"
      :board="board"
      :disabled="status?.moving"
      @draw="show.command"
    />
    <div
      v-if="board.blank"
      class="absolute inset-0 z-30"
      :style="{ backgroundColor: board.blank }"
      data-test-id="projector-blank"
    />
    <RehearsalClock v-if="take?.active" />
    <ShowTransport v-if="status" :show="show" :status="status" />
    <AudiencePanel
      v-if="stageHost?.audienceStart"
      :host="stageHost"
      :board="board"
      :engagement="engagement"
      @navigate="show.command"
    />
  </div>
</template>
