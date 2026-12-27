<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { useTemplateRef, watchPostEffect } from 'vue'

import type { previewScene } from '@/app/editor/slides/vector/preview'

const { split, label, source, scene } = defineProps<{
  scene: ReturnType<typeof previewScene>
  label: string
  split: boolean
  source: boolean
}>()
const preview = useTemplateRef<HTMLCanvasElement>('preview')
const { width, height } = useElementSize(preview)

watchPostEffect(() => {
  const output = preview.value
  const ctx = output?.getContext('2d')
  if (!ctx || !output || !width.value || !height.value) return
  const ratio = output.ownerDocument.defaultView?.devicePixelRatio ?? 1
  const w = width.value,
    h = height.value
  output.width = Math.ceil(w * ratio)
  output.height = Math.ceil(h * ratio)
  const box = scene.viewBox
  const scale = Math.min(w / box.width, h / box.height)
  if (!Number.isFinite(scale) || scale <= 0) return
  ctx.scale(ratio, ratio)
  ctx.translate((w - box.width * scale) * 0.5, (h - box.height * scale) * 0.5)
  ctx.scale(scale, scale)
  ctx.translate(-box.x, -box.y)
  for (const node of scene.shapes) {
    const { a, b, c, d, e, f } = node.transform
    ctx.save()
    ctx.transform(a, b, c, d, e, f)
    for (const path of node.paths) {
      const layer = new Path2D(path.data)
      if (path.closed) {
        ctx.fillStyle = path.paint
        ctx.globalAlpha = split ? 0.24 : 0.15
        ctx.fill(layer, path.windingRule === 'EVENODD' ? 'evenodd' : 'nonzero')
        ctx.globalAlpha = 1
      }
      ctx.strokeStyle = path.paint
      ctx.lineWidth = (path.closed ? 1.5 : 2) / scale
      ctx.stroke(layer)
    }
    if (source) {
      ctx.lineWidth = 1 / scale
      ctx.strokeStyle = getComputedStyle(output).color
      ctx.globalAlpha = 0.68
      ctx.setLineDash([4 / scale, 3 / scale])
      ctx.stroke(new Path2D(node.source))
      ctx.fillStyle = ctx.strokeStyle
      for (const { x, y } of node.points)
        ctx.fillRect(x - 1.6 / scale, y - 1.6 / scale, 3.2 / scale, 3.2 / scale)
    }
    if (node.anchors.length) {
      ctx.globalAlpha = 1
      ctx.setLineDash([])
      ctx.fillStyle = '#ff5c16'
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1 / scale
      ctx.beginPath()
      for (const { x, y } of node.anchors)
        ctx.rect(x - 2.6 / scale, y - 2.6 / scale, 5.2 / scale, 5.2 / scale)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }
})
</script>
<template>
  <canvas ref="preview" class="absolute inset-0 size-full" role="img" :aria-label="label" />
</template>
