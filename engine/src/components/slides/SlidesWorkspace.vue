<script setup lang="ts">
import { useElementSize, useLocalStorage } from '@vueuse/core'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  ref,
  useTemplateRef,
  watch
} from 'vue'

import { resolveEditorProfile } from '@open-pencil/core'
import { screenToWorld, worldToScreen } from '@open-pencil/core/geometry'
import type { SceneNode } from '@open-pencil/scene-graph'
import { slideNumbers, slideRows } from '@open-pencil/scene-graph/slides'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'

import { useEditorStore } from '@/app/editor/active-store'
import { provideSlideCommands } from '@/app/editor/slides/commands'
import { readGenerated } from '@/app/editor/slides/graphics/art'
import { isArtTool, type ArtTool } from '@/app/editor/slides/graphics/tools'
import { slideDrawingDefaults } from '@/app/editor/slides/themes/drawing'
import { remToPx } from '@/app/shell/root-font-size'
import { onStageCommand, stageAction } from '@/app/stage/session'
import CanvasSplitRoot from '@/components/canvas/CanvasSplitRoot.vue'
import ActiveRoomOverlay from '@/components/collab-room/ActiveRoomOverlay.vue'
import CommentsPanel from '@/components/comments/CommentsPanel.vue'
import DesignPanel from '@/components/DesignPanel.vue'
import ZoomDropdown from '@/components/editor/ZoomDropdown.vue'
import FindPanel from '@/components/find/FindPanel.vue'
import LayerTree from '@/components/LayerTree/LayerTree.vue'
import VersionsHost from '@/components/stage/VersionsHost.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

import AnimatePanel from './animate/AnimatePanel.vue'
import DataHost from './data/DataHost.vue'
import MediaPreview from './media/MediaPreview.vue'
import MovieExportDialog from './movie/MovieExportDialog.vue'
import OutlineHost from './outline/OutlineHost.vue'
import PluginHost from './plugins/PluginHost.vue'
import PresentButton from './present/PresentButton.vue'
import RehearsalReview from './present/RehearsalReview.vue'
import SlideInspector from './SlideInspector.vue'
import SlideNotes from './SlideNotes.vue'
import SlideNudge from './SlideNudge.vue'
import SlideOutlines from './SlideOutlines.vue'
import SlidesPanel from './SlidesPanel.vue'
import SlidesPanelTemplates from './SlidesPanelTemplates.vue'
import SlidesProfile from './SlidesProfile.vue'
import SlidesShareDialog from './SlidesShareDialog.vue'
import SlidesShortcuts from './SlidesShortcuts.vue'
import SlidesWorkspaceFile from './SlidesWorkspaceFile.vue'
import SlidesWorkspaceTools from './SlidesWorkspaceTools.vue'
import VectorDialogHost from './vector/VectorDialogHost.vue'

const { tabId, advanced = false } = defineProps<{ tabId: string; advanced?: boolean }>()
const emit = defineEmits<{ design: [] }>()
const store = useEditorStore()
store.setDrawingDefaults((type, parentId, context) =>
  slideDrawingDefaults(store.graph, type, parentId, context)
)
const messages = useMessages('slides')
const panels = useMessages('panels')
const stage = useMessages('stage')
const minimized = ref(false)
const outlines = ref(false)
const labels = useLocalStorage('stage:slides:extra-labels', false)
const showUI = computed(() => store.state.showUI)
const commandLabels = useMessages('slideCommands')
const actions = provideSlideCommands(tabId, minimized, labels, outlines)
watch(minimized, () => {
  leftOpen.value = false
  rightOpen.value = false
})
const share = ref(false)
const shortcuts = ref(false)
const DeckCheck = defineAsyncComponent(() => import('./DeckCheck.vue'))
const preflight = ref(false)
const GPTPanel = defineAsyncComponent(() => import('./outline/GPTPanel.vue'))
const chatLoaded = ref(false)
const chatOpen = ref(false)
const StyleLibrary = defineAsyncComponent(() => import('./themes/StyleLibrary.vue'))
const styleLibrary = ref(false)
const gallery = ref(false)
const layersOpen = ref(true)
const filmstripRef = useTemplateRef<InstanceType<typeof SlidesPanel>>('filmstripRef')
const SpellCheck = defineAsyncComponent(() => import('./spelling/SpellCheck.vue'))
const spelling = ref(false)
onDeactivated(() => {
  spelling.value = false
})
const ReplaceFonts = defineAsyncComponent(() => import('./themes/ReplaceFonts.vue'))
const replacingFonts = ref(false)
onDeactivated(() => {
  replacingFonts.value = false
})
const ArtDialog = defineAsyncComponent(() => import('./graphics/ArtDialog.vue'))
const artMode = ref<ArtTool>()
onDeactivated(() => {
  artMode.value = undefined
})
const nudgeDialog = ref(false)
const storedStrip = useLocalStorage('stage:slides:filmstrip-width', 15)
const storedLayers = useLocalStorage('stage:slides:layers-height', 298)
const notesEditor = useTemplateRef<InstanceType<typeof SlideNotes>>('notesEditor')
const hasNotes = useLocalStorage('stage:slides:notes-visible', true)
const notesHeight = useLocalStorage('stage:slides:notes-height', 96)
const notesVisible = computed(
  () => showUI.value && !minimized.value && staged.value && hasNotes.value
)
const drawnNotesHeight = computed(() =>
  Math.max(32, Math.min(height.value * 0.35, notesHeight.value))
)
function toggleNotes() {
  if (minimized.value) {
    minimized.value = false
    hasNotes.value = true
    if (!staged.value) single()
    return
  }
  if (!staged.value) {
    hasNotes.value = true
    single()
    return
  }
  hasNotes.value = !hasNotes.value
}
onStageCommand(({ command, tab }) => {
  if (tab !== tabId) return
  if (command === 'gpt' && !store.state.presentation) {
    chatLoaded.value = true
    chatOpen.value = !chatOpen.value || !showUI.value || minimized.value
    if (!showUI.value) store.state.showUI = true
    minimized.value = false
    return
  }
  if (command === 'spelling' && !store.state.presentation) {
    spelling.value = true
    return
  }
  if (command === 'replace-fonts' && !store.state.presentation) {
    replacingFonts.value = true
    return
  }
  if (isArtTool(command) && !store.state.presentation) {
    artMode.value = command
    return
  }
  if (command === 'minimize') {
    store.state.showUI = true
    minimized.value = !minimized.value
    return
  }
  if (command === 'toggle-ui') {
    store.state.showUI = !store.state.showUI
    return
  }
  if (
    ['templates', 'focus-notes', 'actions', 'plugins', 'assets', 'design'].includes(command)
  ) {
    store.state.showUI = true
    if (command === 'templates' || command === 'focus-notes') minimized.value = false
  }
  if (command === 'design') emit('design')
  else if (command === 'slide-view') single()
  else if (command === 'grid-view') grid()
  else if (command === 'templates') gallery.value = true
  else if (command === 'preflight' && !store.state.presentation) {
    share.value = false
    preflight.value = true
  } else if (command === 'style-library') styleLibrary.value = true
  else if (command === 'share') share.value = true
  else if (command === 'nudge') nudgeDialog.value = true
  else if (command === 'shortcuts') shortcuts.value = true
  else if (command === 'toggle-notes') toggleNotes()
  else if (command === 'focus-notes') {
    hasNotes.value = true
    void nextTick(() => notesEditor.value?.focus())
  }
})
onDeactivated(() => {
  preflight.value = false
  styleLibrary.value = false
  share.value = false
  shortcuts.value = false
  gallery.value = false
})
const area = useTemplateRef<HTMLElement>('area')
const { width, height } = useElementSize(area)
const section = ref<'design' | 'animate'>('design')
const staged = computed(() => store.state.focusedSlideId !== null)
const slides = useSceneComputed(() => slideRows(store.graph, store.state.currentPageId).flat())
const numbers = useSceneComputed(() => slideNumbers(store.graph, store.state.currentPageId))
const canEdit = computed(() => {
  const profile = resolveEditorProfile(store.state)
  return profile.edits && profile.layerEdits === 'all'
})
const selected = useSceneComputed(() => {
  for (const id of store.state.selectedIds) {
    const slide = store.graph.closest(id, (n) => n.type === 'SLIDE')
    if (slide) return slide
  }
  return undefined
})
const lastSlide = ref<string | null>(null)
const small = computed(() => width.value < remToPx(40))
const narrow = computed(() => width.value < remToPx(51))
const leftOpen = ref(false)
const rightOpen = ref(false)
const docked = computed(() => !minimized.value && (staged.value || advanced))
const filmstrip = computed(
  () =>
    showUI.value && (store.find.isOpen.value || leftOpen.value || (docked.value && !small.value))
)
const chatVisible = computed(() => chatOpen.value && showUI.value && !minimized.value && !store.state.presentation)
const inspector = computed(
  () =>
    showUI.value &&
    (chatVisible.value || rightOpen.value ||
      store.state.activeTool === 'COMMENT' ||
      (!narrow.value && (docked.value || (!minimized.value && !!selected.value))))
)
function toggleInspector() {
  const close = inspector.value
  if (store.state.activeTool === 'COMMENT') store.setTool('SELECT')
  rightOpen.value = !close
}
const leftWidth = computed(() =>
  Math.round(Math.max(remToPx(11), Math.min(remToPx(storedStrip.value), width.value * 0.31)))
)
const rightWidth = computed(() => chatVisible.value ? Math.min(remToPx(21.5), width.value - 24) : remToPx(15))
const layerHeight = computed(() => Math.max(80, Math.min(storedLayers.value, height.value * 0.6)))
const rightPinned = computed(() => inspector.value && !narrow.value && docked.value)
const leftPinned = computed(() => filmstrip.value && !small.value)
const surface = 'absolute z-10 flex min-h-0 flex-col overflow-hidden bg-panel text-surface'
const floating = 'top-3 rounded-xl border border-border shadow-[0_1px_3px_#0001,0_4px_16px_#0001]'
const viewToggle =
  'h-6 w-8 shrink-0 rounded-[0.3125rem] text-surface aria-pressed:border-transparent aria-pressed:bg-hover aria-pressed:text-surface'
const previousChrome = store.getViewportChrome()
const insets = computed(() =>
  !showUI.value
    ? { left: 0, right: 0, bottom: 0, top: 0 }
    : {
        // The scene fitter already adds 45/25 px at the horizontal edges.
        left: leftPinned.value ? leftWidth.value - 29 : 0,
        right: rightPinned.value
          ? rightWidth.value - 9
          : !minimized.value && !staged.value && !narrow.value
            ? rightWidth.value + 6
            : 0,
        top: staged.value && !minimized.value ? (narrow.value ? 45 : 0) : 50,
        bottom: (notesVisible.value ? drawnNotesHeight.value + 8 : 0) + 52
      }
)
const toolbarPosition = computed(() => {
  const left = leftPinned.value ? leftWidth.value : 0
  const right =
    rightPinned.value || (!staged.value && inspector.value && !narrow.value) ? rightWidth.value : 0
  if (width.value - left - right < remToPx(29)) return undefined
  return { left: 'calc(50% + ' + (left - right) / 2 + 'px)' }
})
function resize(event: PointerEvent, axis: 'strip' | 'layers' | 'notes') {
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  const originX = event.clientX,
    originY = event.clientY
  const from =
    axis === 'strip'
      ? leftWidth.value
      : axis === 'layers'
        ? layerHeight.value
        : drawnNotesHeight.value
  const scale = remToPx(1)
  const sign = getComputedStyle(target).direction === 'rtl' ? -1 : 1
  target.setPointerCapture(event.pointerId)
  target.onpointermove = (move) => {
    if (axis === 'strip')
      storedStrip.value = Math.max(
        11,
        Math.min(26, (from + (move.clientX - originX) * sign) / scale)
      )
    if (axis === 'layers')
      storedLayers.value = Math.max(80, Math.min(height.value * 0.6, from + originY - move.clientY))
    if (axis === 'notes')
      notesHeight.value = Math.max(36, Math.min(height.value * 0.35, from + originY - move.clientY))
  }
  target.onlostpointercapture = () => {
    target.onpointermove = null
  }
}
let fitFrame = 0
type Camera = Pick<typeof store.state, 'zoom' | 'panX' | 'panY'>
let fittedCamera: Camera | undefined
function currentCamera(): Camera {
  const { zoom, panX, panY } = store.state
  return { zoom, panX, panY }
}
function sameCamera(camera: Camera) {
  const { zoom, panX, panY } = store.state
  return camera.zoom === zoom && camera.panX === panX && camera.panY === panY
}
// Fitting follows a change of view. Once the user navigates the free canvas,
// opening the inspector or resizing panels must not take over their camera.
function fit(force = false) {
  // The editor already restored the free canvas. Panel layout and the
  // post-flush view watcher must not fit over it on the next frame.
  if (!staged.value && store.state.slideGridViewport) {
    cancelAnimationFrame(fitFrame)
    return
  }
  if (!force && !staged.value && fittedCamera && !sameCamera(fittedCamera)) return
  const requested = currentCamera()
  cancelAnimationFrame(fitFrame)
  fitFrame = requestAnimationFrame(() => {
    if (!area.value?.isConnected || width.value <= 0 || height.value <= 0 || store.state.presentation) return
    if (!sameCamera(requested)) return
    store.zoomToFit()
    fittedCamera = currentCamera()
  })
}
watch(
  insets,
  (value, previous) => {
    if (
      previous &&
      previous.left === value.left &&
      previous.right === value.right &&
      previous.top === value.top &&
      previous.bottom === value.bottom
    )
      return
    store.setViewportChrome(value)
    fit()
  },
  { immediate: true }
)
// useElementSize returns shallow refs. Combining them in one watch with
// scene-derived arrays made every selection or graph edit force a refit.
watch([width, height], () => fit(), { flush: 'post' })
watch(staged, () => fit(true), { flush: 'post' })
watch(() => slides.value.length, () => fit(), { flush: 'post' })
watch(
  () => store.state.focusedSlideId,
  (id) => {
    if (id) lastSlide.value = id
    rightOpen.value = false
    leftOpen.value = false
  },
  { immediate: true }
)
watch(
  () => store.state.activeTool,
  (tool) => {
    if (tool === 'COMMENT') rightOpen.value = true
    else if (!staged.value || narrow.value) rightOpen.value = false
  }
)
const hadRulers = store.state.showRulers
store.state.showRulers = false
onBeforeUnmount(() => {
  store.setDrawingDefaults()
  cancelAnimationFrame(fitFrame)
  store.state.showRulers = hadRulers
  store.setViewportChrome(previousChrome)
})
function label(slide: SceneNode) {
  const number = numbers.value.get(slide.id)
  return number ? messages.value.slideNumber({ number }) : messages.value.skippedSlide
}
function single(id?: string) {
  const target =
    id ??
    selected.value?.id ??
    slides.value.find((s) => s.id === lastSlide.value)?.id ??
    slides.value.at(0)?.id
  if (!target) return
  const alreadyStaged = staged.value
  store.select([target])
  store.focusSlide(target)
  if (alreadyStaged) fit(true)
}
function grid() {
  if (!staged.value) return
  store.focusSlide(null)
}
function dive(event: MouseEvent) {
  if (
    store.state.activeTool !== 'SELECT' ||
    store.state.editingTextId ||
    store.state.nodeEditState ||
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
    !(event.target instanceof HTMLCanvasElement)
  )
    return
  const rect = event.target.getBoundingClientRect()
  const point = screenToWorld(store.state, { x: event.clientX - rect.x, y: event.clientY - rect.y })
  const found = slides.value.find((slide) => {
    const pos = store.graph.getAbsolutePosition(slide.id)
    return (
      point.x >= pos.x &&
      point.x <= pos.x + slide.width &&
      point.y >= pos.y &&
      point.y <= pos.y + slide.height
    )
  })
  if (!found) return
  const hit = store.graph.hitTestDeep(point.x, point.y, found.id)
  const formula = hit && store.graph.closest(hit.id, (node) => readGenerated(node)?.type === 'tex')
  if (formula && canEdit.value && !formula.locked) {
    event.preventDefault()
    event.stopPropagation()
    store.select([formula.id])
    artMode.value = 'tex'
    return
  }
  // Double-clicking an object enters its group, path or text editor in place.
  // Only double-clicking the slide background opens the single-slide view.
  if (staged.value || hit) return
  event.preventDefault()
  event.stopPropagation()
  single(found.id)
}
function canvasPress() {
  if (small.value) leftOpen.value = false
  if (narrow.value || !docked.value) rightOpen.value = false
}
const blank = useSceneComputed(() => {
  const id = store.state.focusedSlideId
  const slide = id ? store.graph.getNode(id) : undefined
  if (
    !slide ||
    !canEdit.value ||
    slide.locked ||
    slide.childIds.length ||
    slide.fills.some((fill) => fill.type !== 'SOLID') ||
    store.state.activeTool !== 'SELECT'
  )
    return null
  const pos = worldToScreen(store.state, store.graph.getAbsolutePosition(slide.id))
  const top = pos.y - 37
  if (
    top < (narrow.value ? 66 : 8) ||
    top > height.value - 90 ||
    pos.x < 0 ||
    pos.x > width.value - 145
  )
    return null
  return { id: slide.id, style: { left: pos.x + 'px', top: top + 'px' } }
})
const notesPosition = useSceneComputed(() => {
  const slide = slides.value.find((s) => s.id === store.state.focusedSlideId)
  if (!slide) return {}
  const pos = worldToScreen(store.state, store.graph.getAbsolutePosition(slide.id))
  const min = leftPinned.value ? leftWidth.value + 16 : 16
  const max = width.value - (rightPinned.value ? rightWidth.value + 16 : 16)
  const w = Math.min(max - min, Math.max(200, slide.width * store.state.zoom))
  return {
    left: Math.max(min, Math.min(max - w, pos.x)) + 'px',
    width: Math.max(w, 0) + 'px',
    bottom: '4.5rem',
    height: drawnNotesHeight.value + 'px'
  }
})
function adjustLayerHeight(value: number) {
  storedLayers.value = Math.max(80, Math.min(height.value * 0.6, value))
}
function newBlank() {
  store.addSlide()
  if (staged.value) void nextTick(() => filmstripRef.value?.scrollToCurrent())
}
</script>

<template>
  <div
    ref="area"
    class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-muted/5 text-2xs font-[450] text-surface [--color-border:#e6e6e6] [--color-hover:#f2f2f2] [--color-muted:#757575] [--color-surface:#151515] dark:[--color-border:#444] dark:[--color-hover:#383838] dark:[--color-muted:#aaa] dark:[--color-surface:#f5f5f5]"
    :data-deck-view="staged ? 'single' : 'grid'"
    :data-design-mode="advanced"
    :data-deck-ui="!showUI ? 'hidden' : minimized ? 'minimal' : 'full'"
  >
    <div class="absolute inset-0 flex" @dblclick.capture="dive" @pointerdown.capture="canvasPress">
      <CanvasSplitRoot />
      <MediaPreview />
      <ActiveRoomOverlay v-show="showUI" />
      <SlideOutlines
        v-if="(labels || outlines) && !store.state.presentation"
        :outlines="outlines"
        :labels="labels"
        :width="width"
        :height="height"
      />
    </div>
    <aside
      v-show="showUI"
      :class="[
        surface,
        filmstrip ? 'start-0 inset-y-0 border-e border-border' : floating + ' start-3'
      ]"
      :style="{
        width: filmstrip ? leftWidth + 'px' : undefined,
        maxWidth: filmstrip ? 'calc(100% - 1rem)' : small ? 'calc(100% - 8.5rem)' : 'min(62%,35rem)'
      }"
      data-test-id="deck-left"
      data-canvas-obstacle
    >
      <SlidesWorkspaceFile :inline="!filmstrip" :compact="small && !filmstrip">
        <SlidesPanelTemplates
          v-if="!filmstrip && (!staged || !small)"
          v-model:open="gallery"
          :slides="slides"
          :label="label"
          :disabled="!canEdit"
          :wide="!small"
        />
        <IconButton
          v-if="minimized"
          :label="commandLabels.restore"
          data-test-id="deck-restore"
          @click="minimized = false"
          ><icon-lucide-panels-top-left class="size-4"
        /></IconButton>
        <IconButton
          v-if="small && !minimized"
          :label="messages.slides"
          @click="leftOpen = !leftOpen"
        >
          <icon-lucide-panel-left class="size-4" data-direction="reading" />
        </IconButton>
        <div class="flex shrink-0 items-center">
          <IconButton
            v-if="!small || !staged"
            :class="viewToggle"
            :label="messages.slideView"
            :active="staged"
            :disabled="slides.length === 0"
            toggle
            :data-test-id="!staged ? 'slides-toggle-view' : 'deck-single'"
            @click="single()"
          >
            <icon-lucide-panels-left-bottom class="size-4" />
          </IconButton>
          <IconButton
            v-if="!small || staged"
            :class="viewToggle"
            :label="messages.gridView"
            :active="!staged"
            toggle
            :data-test-id="staged ? 'slides-toggle-view' : 'deck-grid'"
            @click="grid"
          >
            <icon-lucide-layout-grid class="size-4" />
          </IconButton>
        </div>
      </SlidesWorkspaceFile>
      <template v-if="filmstrip">
        <FindPanel v-if="store.find.isOpen.value" />
        <template v-else>
          <div
            class="flex shrink-0 items-center border-b border-border p-2"
            :class="{ '!p-4': !staged }"
          >
            <SlidesPanelTemplates
              v-model:open="gallery"
              :slides="slides"
              :label="label"
              :disabled="!canEdit"
              wide
            />
            <IconButton
              class="h-6 w-6.5 shrink-0 rounded-s-none rounded-e-md border border-s-0 border-border text-surface hover:bg-hover"
              :label="stage.addBlank"
              :disabled="!canEdit"
              data-test-id="slides-add"
              @click="newBlank"
              ><icon-lucide-plus class="size-3.5"
            /></IconButton>
          </div>
          <div v-if="staged" class="flex min-h-0 flex-1 flex-col pt-2">
            <SlidesPanel ref="filmstripRef" compact />
          </div>
          <div
            v-if="advanced"
            class="relative flex min-h-0 flex-col border-t border-border"
            :class="{ 'flex-1': !staged }"
            :style="{ height: staged ? (layersOpen ? layerHeight + 'px' : '2.5rem') : undefined }"
          >
            <button
              v-if="staged && layersOpen"
              type="button"
              class="absolute inset-x-0 -top-1 z-10 h-2 cursor-row-resize touch-none hover:bg-accent/20"
              :aria-label="panels.layers"
              @pointerdown.prevent="resize($event, 'layers')"
              @dblclick="storedLayers = 298"
              @keydown.up.prevent="adjustLayerHeight(layerHeight + 10)"
              @keydown.down.prevent="adjustLayerHeight(layerHeight - 10)"
            />
            <button
              type="button"
              :aria-expanded="layersOpen"
              class="flex h-10 shrink-0 items-center gap-2 px-4 font-semibold hover:bg-hover"
              @click="layersOpen = !layersOpen"
            >
              {{ panels.layers }}
              <icon-lucide-chevron-down
                class="ms-auto size-3.5"
                :class="{ '-rotate-90 rtl:rotate-90': !layersOpen }"
              />
            </button>
            <LayerTree v-if="layersOpen" data-test-id="layers-tree" />
          </div>
        </template>
      </template>
    </aside>
    <button
      v-if="filmstrip && !small"
      type="button"
      class="absolute inset-y-0 z-[11] w-1 cursor-col-resize touch-none hover:bg-accent/40"
      :aria-label="messages.slides"
      :style="{ insetInlineStart: leftWidth - 2 + 'px' }"
      @pointerdown.prevent="resize($event, 'strip')"
      @dblclick="storedStrip = 15"
      @keydown.left.prevent="storedStrip = Math.max(11, storedStrip - 0.5)"
      @keydown.right.prevent="storedStrip = Math.min(26, storedStrip + 0.5)"
    />
    <aside
      v-show="showUI"
      :class="[
        surface,
        rightPinned ? 'end-0 inset-y-0 border-s border-border' : floating + ' end-3',
        inspector && !rightPinned ? 'bottom-3' : ''
      ]"
      :style="{ width: inspector ? rightWidth + 'px' : undefined }"
      data-canvas-obstacle
      data-test-id="deck-right"
    >
      <GPTPanel v-if="chatLoaded" v-show="chatVisible" :visible="chatVisible" @close="chatOpen = false" />
      <div v-if="!chatVisible" class="flex h-12 shrink-0 items-center gap-1 px-2">
        <IconButton
          v-if="!rightPinned && (!selected || narrow || minimized)"
          :label="panels.design"
          :active="inspector"
          toggle
          data-test-id="deck-inspector"
          @click="toggleInspector"
        >
          <icon-lucide-sliders-horizontal class="size-4" />
        </IconButton>
        <SlidesProfile v-if="inspector && !narrow" />
        <div v-if="!inspector && !small" class="ms-auto flex items-center">
          <ZoomDropdown slides v-model:labels="labels" />
        </div>
        <div class="ms-auto flex size-8 shrink-0 items-center" data-test-id="deck-play">
          <PresentButton compact />
        </div>
        <button
          v-if="!small || inspector"
          type="button"
          class="flex h-8 shrink-0 items-center justify-center rounded-md bg-[#ff5c16] px-3 text-2xs font-medium text-white hover:bg-[#e65211]"
          data-test-id="deck-share"
          @click="share = true"
        >
          {{ stage.share }}
        </button>
      </div>
      <template v-if="inspector && !chatVisible">
        <CommentsPanel v-if="store.state.activeTool === 'COMMENT'" />
        <template v-else>
          <div class="flex shrink-0 items-center gap-0.5 border-b border-border px-2 pb-2">
            <button
              type="button"
              class="h-6 rounded-[0.3125rem] px-2 text-2xs font-medium text-muted aria-pressed:bg-hover aria-pressed:text-surface"
              :aria-pressed="section === 'design'"
              data-test-id="properties-tab-design"
              @click="section = 'design'"
            >
              {{ panels.design }}
            </button>
            <button
              type="button"
              class="h-6 rounded-[0.3125rem] px-2 text-2xs font-medium text-muted aria-pressed:bg-hover aria-pressed:text-surface"
              :aria-pressed="section === 'animate'"
              data-test-id="properties-tab-animate"
              @click="section = 'animate'"
            >
              {{ messages.animate }}
            </button>
            <div class="ms-auto flex h-6 items-center">
              <ZoomDropdown slides v-model:labels="labels" />
            </div>
          </div>
          <div
            v-if="section === 'design' && actions.removeAutoLayout"
            class="shrink-0 border-b border-border p-2"
          >
            <button
              type="button"
              data-test-id="slide-remove-auto-layout"
              class="flex h-8 w-full items-center gap-1.5 rounded-md bg-hover px-2 text-2xs font-medium text-surface hover:bg-active focus-visible:ring-1 focus-visible:ring-accent"
              @click="actions.removeAutoLayout.action?.()"
            >
              <icon-lucide-list-minus class="size-4 shrink-0" />
              <span class="min-w-0 flex-1 text-start leading-tight">{{ actions.removeAutoLayout.label }}</span>
              <span class="shrink-0 text-muted">{{ actions.removeAutoLayout.shortcut }}</span>
            </button>
          </div>
          <AnimatePanel v-if="section === 'animate'" />
          <DesignPanel v-else-if="advanced" />
          <SlideInspector v-else />
        </template>
      </template>
    </aside>
    <div
      v-if="blank && !advanced && showUI && !minimized"
      :style="blank.style"
      class="absolute z-[2]"
      data-canvas-obstacle
    >
      <SlidesPanelTemplates
        :blank-id="blank.id"
        :slides="slides"
        :label="label"
        :disabled="!canEdit"
      />
    </div>
    <div
      v-if="notesVisible"
      :style="notesPosition"
      class="absolute z-[2] flex flex-col border-t border-black/10 pt-2 dark:border-white/10"
      data-canvas-obstacle
    >
      <SlideNotes ref="notesEditor" compact />
      <button
        type="button"
        :aria-label="messages.notes"
        class="group absolute -top-1 left-1/2 flex h-2 w-22 -translate-x-1/2 cursor-ns-resize touch-none items-center justify-center"
        @pointerdown.prevent="resize($event, 'notes')"
        @dblclick="notesHeight = 96"
        @keydown.up.prevent="notesHeight = drawnNotesHeight + 12"
        @keydown.down.prevent="notesHeight = drawnNotesHeight - 12"
      >
        <span class="h-0.75 w-8 rounded-full bg-muted/25 group-hover:bg-muted" />
      </button>
      <IconButton
        class="absolute end-0 top-2 size-6 text-muted"
        :label="stage.hideNotes"
        data-test-id="deck-notes-toggle"
        @click="toggleNotes"
      >
        <icon-lucide-chevrons-down class="size-3.5" />
      </IconButton>
    </div>
    <IconButton
      v-else-if="showUI && staged && !minimized"
      class="absolute bottom-4 z-[3] size-8 rounded-full bg-panel shadow-sm"
      :label="stage.presenterNotes"
      :style="{ insetInlineStart: (leftPinned ? leftWidth + 16 : 16) + 'px' }"
      data-test-id="deck-notes-toggle"
      @click="toggleNotes"
    >
      <icon-lucide-notebook-text class="size-4" />
    </IconButton>
    <div
      v-if="!showUI"
      class="absolute start-0 top-0 z-10 p-4 opacity-0 transition-opacity focus-within:opacity-100 hover:opacity-100"
    >
      <IconButton
        :label="commandLabels.show"
        class="size-8 bg-panel shadow-sm"
        data-test-id="deck-restore-ui"
        @click="store.state.showUI = true"
      >
        <icon-lucide-panels-top-left class="size-4" />
      </IconButton>
    </div>
    <div v-show="showUI" class="contents">
      <SlidesWorkspaceTools
        :tab-id="tabId"
        :advanced="advanced"
        :style="toolbarPosition"
        @design="emit('design')"
      />
      <IconButton
        v-if="!chatVisible"
        :label="stage.help"
        class="absolute end-6 bottom-5 z-20 size-8 rounded-full border border-border bg-panel text-base text-surface shadow-sm hover:bg-hover"
        data-test-id="deck-help"
        @click="stageAction('shortcuts')"
        ><span aria-hidden="true">?</span></IconButton
      >
    </div>
    <MovieExportDialog />
    <DeckCheck v-if="preflight" v-model:open="preflight" />
    <StyleLibrary
      v-if="styleLibrary"
      v-model:open="styleLibrary"
      :slide-id="store.state.focusedSlideId ?? selected?.id ?? slides[0]?.id ?? ''"
    />
    <PluginHost :tab-id="tabId" />
    <RehearsalReview :key="store.getRecoveryId()" />
    <VersionsHost :tab-id="tabId" />
    <OutlineHost :tab-id="tabId" />
    <VectorDialogHost :tab-id="tabId" />
    <DataHost :tab-id="tabId" />
    <SlidesShareDialog v-model:open="share" />
    <SpellCheck v-if="spelling" v-model:open="spelling" />
    <ReplaceFonts v-if="replacingFonts" v-model:open="replacingFonts" />
    <ArtDialog
      v-if="artMode"
      :initial="artMode"
      @update:open="
        (visible) => {
          if (!visible) artMode = undefined
        }
      "
    />
    <SlideNudge v-if="nudgeDialog" v-model:open="nudgeDialog" />
    <SlidesShortcuts v-model:open="shortcuts" />
  </div>
</template>
