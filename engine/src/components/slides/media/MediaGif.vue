<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'

import type { AnimatedImage } from '@open-pencil/canvaskit'
import type { SkiaRenderer } from '@open-pencil/core/canvas'
import { mediaFrameKey } from '@open-pencil/scene-graph/images'

import { useEditorStore } from '@/app/editor/active-store'
import type { GifTrack, MediaSurface } from '@/app/editor/slides/media/playback'

const { surface, track } = defineProps<{ track: GifTrack; surface: MediaSurface }>()
const { id, poster, bytes } = track
const store = useEditorStore()
const key = mediaFrameKey(id, poster)
let animation: AnimatedImage | null = null
let current: SkiaRenderer | null = null
let frame = 0
let next = 0
let loops = 0
const MIN_FRAME_MS = 16

function release() {
  animation?.delete()
  animation = null
  if (current && !current.destroyed) {
    current.setLiveImage(key, null, [id])
    surface.render()
  }
  current = null
}

function tick(now: number) {
  const renderer = surface.getRenderer()
  if (!renderer || renderer.destroyed) {
    frame = requestAnimationFrame(tick)
    return
  }
  if (renderer !== current) {
    release()
    animation = renderer.ck.MakeAnimatedImageFromEncoded(bytes)
    if (!animation || animation.getFrameCount() < 2) {
      animation?.delete()
      animation = null
      return
    }
    current = renderer
    next = now + Math.max(MIN_FRAME_MS, animation.currentFrameDuration())
  }
  if (animation && now >= next) {
    let delay = animation.decodeNextFrame()
    if (delay < 0) {
      const repeats = animation.getRepetitionCount()
      if (repeats >= 0 && loops++ >= repeats) return
      animation.reset()
      delay = animation.currentFrameDuration()
    }
    const image = animation.makeImageAtCurrentFrame()
    if (image) {
      renderer.setAnimatedFrame(key, image, id)
      surface.render()
    }
    next = now + Math.max(MIN_FRAME_MS, delay)
  }
  frame = requestAnimationFrame(tick)
}

watch(
  () => store.state.presentation?.paused,
  (paused) => {
    cancelAnimationFrame(frame)
    if (!paused) frame = requestAnimationFrame(tick)
  }
)
onMounted(() => {
  if (!store.state.presentation?.paused) frame = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  release()
})
</script>
<template><span hidden aria-hidden="true" data-slot="animated-gif" /></template>
