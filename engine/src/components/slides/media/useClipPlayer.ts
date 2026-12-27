import { useEventListener } from '@vueuse/core'
import { clamp } from 'es-toolkit/math'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type Ref } from 'vue'

import type { SkiaRenderer } from '@open-pencil/core/canvas'
import { mediaFrameKey } from '@open-pencil/scene-graph/images'
import { isAbortError } from '@open-pencil/std/errors'

import { useEditorStore } from '@/app/editor/active-store'
import { videoPoster } from '@/app/editor/slides/media/files'
import {
  clipSource,
  mediaControls,
  playbackRange,
  type ClipTrack,
  type MediaControls,
  type MediaSurface
} from '@/app/editor/slides/media/playback'

export interface PlayerProps {
  track: ClipTrack
  surface: MediaSurface
  presenting: boolean
  moving?: boolean
  width: number
  height: number
}

/** Browser media owns decoding and sound. CanvasKit draws frames as the layer's real fill. */
export function useClipPlayer(props: PlayerProps, element: Ref<HTMLMediaElement | null>) {
  const store = useEditorStore()
  const inspector = mediaControls(store)
  const { id, bytes, settings } = props.track
  let source: ReturnType<typeof clipSource> | undefined
  const media = computed(() => props.track.settings)
  const duration = ref(settings.duration)
  const time = ref(settings.start)
  const playing = ref(false)
  const ready = ref(false)
  const failed = ref(!bytes)
  const cropping = ref(false)
  const muted = ref(settings.muted)
  const volume = ref(settings.volume)
  const range = computed(() => playbackRange(media.value, duration.value))
  const liveKey = computed(() => mediaFrameKey(id, props.track.poster))
  const fallback = ref(false)
  const started = ref(false)
  const blocked = ref(false)
  let renderer: SkiaRenderer | null = null
  let frame = 0
  let videoFrame = 0
  let videoClock: HTMLVideoElement | null = null
  let disposed = false
  let autoplayAttempted = false
  let finished = false
  let resumePlayback = false
  const suspended = computed(() => props.presenting && !!store.state.presentation?.paused)
  watch(suspended, (hold) => {
    const player = element.value
    if (!player) return
    if (hold) {
      resumePlayback = !player.paused
      player.pause()
    } else if (resumePlayback) {
      resumePlayback = false
      void play()
    } else autoplay()
  })

  function clearTexture(key: string) {
    if (renderer && !renderer.destroyed && renderer.images.live.has(key)) {
      renderer.setLiveImage(key, null, [id])
      props.surface.render()
    }
    renderer = null
  }

  function hasCurrentFrame(player: HTMLMediaElement | null): player is HTMLVideoElement {
    return (
      player instanceof HTMLVideoElement &&
      player.readyState >= player.HAVE_CURRENT_DATA &&
      !player.seeking &&
      player.videoWidth > 0
    )
  }

  function publish() {
    const player = element.value
    if (disposed || !started.value || fallback.value || !hasCurrentFrame(player)) return
    const next = props.surface.getRenderer()
    if (!next || next.destroyed) return
    if (renderer && next !== renderer) clearTexture(liveKey.value)
    renderer = next
    if (player.width !== player.videoWidth) player.width = player.videoWidth
    if (player.height !== player.videoHeight) player.height = player.videoHeight
    try {
      fallback.value = !renderer.setLiveImage(liveKey.value, player, [id])
      props.surface.render()
    } catch {
      clearTexture(liveKey.value)
      fallback.value = true
    }
  }

  // Chromium batches playback statistics for the transparent video behind the canvas.
  // Drive texture uploads from actual video frames, never from totalVideoFrames.
  function drawVideoFrame() {
    const player = videoClock
    if (!player || player.paused || disposed) return
    if (!range.value.end || player.currentTime < range.value.end) publish()
    if (!fallback.value && videoClock === player) {
      videoFrame = player.requestVideoFrameCallback(drawVideoFrame)
    }
  }

  function stopClocks() {
    cancelAnimationFrame(frame)
    videoClock?.cancelVideoFrameCallback(videoFrame)
    videoClock = null
  }

  function seek(target: number, inspecting = false) {
    const player = element.value
    if (!player || !ready.value || !Number.isFinite(target)) return
    finished = false
    started.value = true
    time.value = inspecting
      ? clamp(target, 0, range.value.duration)
      : clamp(target, range.value.start, range.value.end)
    player.currentTime = time.value
  }

  async function play() {
    const player = element.value
    if (!player || !source || disposed || suspended.value) return
    const { start, end } = range.value
    if (finished || player.currentTime < start || (end && player.currentTime >= end)) {
      seek(start)
    }
    blocked.value = false
    started.value = true
    try {
      await player.play()
    } catch (error) {
      if (disposed || isAbortError(error)) return
      // Browser autoplay restrictions leave a visible gesture target.
      if (error instanceof DOMException && error.name === 'NotAllowedError') blocked.value = true
      else failed.value = true
    }
  }

  function toggle() {
    const player = element.value
    if (!player || !ready.value) return
    if (player.paused) void play()
    else player.pause()
  }

  function finish() {
    const player = element.value
    if (!player || disposed || finished) return
    if (media.value.loop) {
      seek(range.value.start)
      if (player.paused) void play()
      return
    }
    finished = true
    player.pause()
    time.value = range.value.end
    // A clipped video keeps its last frame in the pause state, ready to replay on click.
    if (!player.ended && range.value.end) player.currentTime = range.value.end
  }

  function tick() {
    const player = element.value
    if (!player || disposed || player.paused) return
    const { start, end } = range.value
    if (!player.seeking && end && player.currentTime >= end) {
      finish()
    } else {
      time.value = Math.max(start, player.currentTime)
      // The playhead and trim boundary must advance even between video frames.
      if (!videoClock && player instanceof HTMLVideoElement) publish()
    }
    if (!player.paused) frame = requestAnimationFrame(tick)
  }

  function syncProperties() {
    const player = element.value
    if (!player) return
    player.muted = muted.value
    player.volume = volume.value
    player.playbackRate = media.value.rate
  }

  function autoplay() {
    if (
      suspended.value ||
      !props.presenting ||
      !media.value.autoplay ||
      !ready.value ||
      autoplayAttempted
    )
      return
    autoplayAttempted = true
    void play()
  }

  function onMetadata() {
    const player = element.value
    if (!player) return
    syncProperties()
    if (Number.isFinite(player.duration) && player.duration > 0) duration.value = player.duration
    if (range.value.start > 0) player.currentTime = range.value.start
  }

  useEventListener(element, 'loadedmetadata', onMetadata)
  useEventListener(element, 'loadeddata', () => {
    ready.value = true
    autoplay()
  })
  useEventListener(element, 'durationchange', () => {
    const measured = element.value?.duration
    if (measured && Number.isFinite(measured)) duration.value = measured
  })
  useEventListener(element, 'play', () => {
    const player = element.value
    if (!player || disposed || player.paused) return
    playing.value = true
    stopClocks()
    if (
      player instanceof HTMLVideoElement &&
      typeof player.requestVideoFrameCallback === 'function' &&
      typeof player.cancelVideoFrameCallback === 'function'
    ) {
      videoClock = player
      videoFrame = player.requestVideoFrameCallback(drawVideoFrame)
    }
    frame = requestAnimationFrame(tick)
  })
  useEventListener(element, 'pause', () => {
    playing.value = false
    stopClocks()
    publish()
  })
  useEventListener(element, 'ended', finish)
  useEventListener(element, 'seeked', () => {
    time.value = element.value?.currentTime ?? time.value
    publish()
  })
  useEventListener(element, 'error', () => {
    stopClocks()
    playing.value = false
    if (!disposed) failed.value = true
  })

  watch(
    () => media.value.volume,
    (value) => {
      volume.value = value
    }
  )
  watch(
    () => media.value.muted,
    (value) => {
      muted.value = value
    }
  )
  watch([muted, volume, () => media.value.rate], syncProperties)
  watch([() => media.value.start, () => media.value.end], ([start], [oldStart]) => {
    if (start !== oldStart || time.value < start || time.value >= range.value.end) seek(start)
  })
  watch(liveKey, (_, old) => {
    clearTexture(old)
    publish()
  })
  watch(
    [() => props.width, () => props.height],
    () => {
      if (!playing.value) publish()
    },
    { flush: 'post' }
  )

  const controls = reactive<MediaControls>({
    id,
    get duration() {
      return duration.value
    },
    get time() {
      return time.value
    },
    get ready() {
      return ready.value
    },
    get playing() {
      return playing.value
    },
    get failed() {
      return failed.value
    },
    get cropping() {
      return cropping.value
    },
    crop() {
      if (cropping.value) {
        cropping.value = false
        return
      }
      if (props.presenting || disposed || !ready.value || !hasCurrentFrame(element.value)) return
      element.value.pause()
      cropping.value = !cropping.value
    },
    toggle,
    seek,
    inspect(target: number) {
      element.value?.pause()
      seek(target, true)
    },
    async poster() {
      const player = element.value
      if (!(player instanceof HTMLVideoElement)) return
      player.pause()
      return videoPoster(player)
    }
  })

  onMounted(async () => {
    const player = element.value
    if (!props.presenting) inspector.value = controls
    if (!player || !bytes) return
    source = clipSource(bytes, settings.mime)
    try {
      const url = await source.ready
      if (disposed) return
      syncProperties()
      player.src = url
    } catch {
      if (!disposed) failed.value = true
    }
  })

  onBeforeUnmount(() => {
    disposed = true
    stopClocks()
    if (inspector.value === controls) inspector.value = null
    const player = element.value
    if (player) {
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
    clearTexture(liveKey.value)
    source?.release()
  })

  return { controls, blocked, muted, volume, fallback, started, range }
}
