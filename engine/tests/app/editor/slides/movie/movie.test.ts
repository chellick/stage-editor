import { describe, expect, test } from 'bun:test'

import { createDocumentGraph } from '@open-pencil/core'
import { parseFigFile } from '@open-pencil/core/io/formats/fig'
import {
  defaultLayerAnimation,
  defaultSlideTransition,
  presentedSlides
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'

import { movieWriter } from '@/app/editor/slides/movie/mp4'
import { moviePlan, moviePlayer, type MovieOptions } from '@/app/editor/slides/movie/schedule'
import { pcmBlock, type Sound } from '@/app/editor/slides/movie/sound'

import { makeOfflineDeck } from '#tests/helpers/export/offline-deck'

const options: MovieOptions = { fps: 24, resolution: 960, hold: 2, audio: true }
describe('MP4 schedule', () => {
  test('honors clips, skips hidden slides, uses real after-delay timings and transitions', async () => {
    const graph = await parseFigFile(await makeOfflineDeck(true))
    const page = graph.getPages()[0].id
    const plan = moviePlan(graph, page, options)
    expect(plan.slides).toHaveLength(3)
    expect(plan.format).toEqual({ width: 960, height: 540, fps: 24 })
    expect(plan.seconds).toBeCloseTo(9, 1)
    expect(plan.slides.map((s) => s.start)).toEqual([
      0,
      expect.closeTo(2.65, 3),
      expect.closeTo(4, 3)
    ])
    const first = plan.slides[0]
    expect(first.clicks).toEqual([0.65])
    expect(first.clips[0].track.settings.start).toBeCloseTo(0.35)
    const frame = moviePlayer(graph, first)
    expect([...frame(0).layers.values()].some((layer) => layer.opacity === 0)).toBeTrue()
    expect(frame(2.3).motion?.size).toBeGreaterThan(0)
    const next = moviePlayer(graph, plan.slides[1])
    expect(next(1.2).slides).toHaveLength(2)
  })
  test('a portrait slide remains portrait, with even dimensions and a whole frame count', () => {
    const graph = createDocumentGraph('slides', 'light')
    const page = graph.getPages()[0].id
    const [id] = presentedSlides(graph, page)
    const slide = expectDefined(graph.getNode(id))
    const settings = expectDefined(slide.slide)
    graph.updateNode(id, {
      width: 600,
      height: 1100,
      slide: {
        ...settings,
        transition: { ...defaultSlideTransition(), timing: { type: 'AFTER_DELAY', delay: 2.025 } }
      }
    })
    const label = graph.createNode('RECTANGLE', id, { animation: defaultLayerAnimation(0) })
    const plan = moviePlan(graph, page, options)
    expect(plan.frames).toBe(49)
    expect(plan.format.width % 2).toBe(0)
    expect(plan.format.height).toBe(960)
    expect(plan.slides[0].transition).toBe(0)
    const scene = moviePlayer(graph, plan.slides[0])
    expect(scene(0).layers.get(label.id)?.opacity).toBe(0)
    expect(scene(2).layers.get(label.id)?.opacity).toBe(1)
  })
  test('PCM mixing respects trim, gain, speed, looping, and shared timing across blocks', () => {
    const source: Sound = {
      left: new Float32Array([0, 0.5, 1, 1]),
      right: new Float32Array([0, 1, 0, 0]),
      begin: 2,
      end: 8,
      offset: 1,
      length: 2,
      loop: true,
      rate: 1,
      volume: 0.5
    }
    expect([...pcmBlock([source], 1, 4)]).toEqual([0, 0.25, 0.5, 0.25, 0, 0.5, 0, 0.5])
    expect([...pcmBlock([source], 5, 4)]).toEqual([0.5, 0.25, 0.5, 0, 0, 0.5, 0, 0])
    const second = { ...source, rate: 0.5, volume: 1, loop: false }
    expect([...pcmBlock([second], 2, 5)]).toEqual([0.5, 0.75, 1, 1, 0, 1, 0.5, 0, 0, 0])
    expect(pcmBlock([source, second], 3, 1)[0]).toBe(1)
  })
  test('an interleaved streaming movie retains sample offsets without seeking', async () => {
    const chunks: Uint8Array[] = []
    const writer = movieWriter({ width: 960, height: 540, fps: 24 }, async (data) => {
      chunks.push(data)
    })
    const packet = (value: number) => ({
      type: 'key',
      byteLength: 4,
      timestamp: value,
      copyTo: (bytes: Uint8Array) => bytes.fill(value)
    })
    writer.video(packet(4), new Uint8Array([1, 66]))
    writer.audio(packet(5), new Uint8Array([17, 144]))
    await writer.drain(true)
    writer.video(packet(6))
    await writer.finish()
    expect(chunks).toHaveLength(3)
    const data = await new Blob(chunks.map((part) => part.slice())).arrayBuffer()
    const text = new TextDecoder('latin1').decode(data)
    expect(text).toContain('avc1')
    expect(text).toContain('mp4a')
    const view = new DataView(data)
    const video = text.indexOf('co64') + 12
    const audio = text.lastIndexOf('co64') + 12
    expect(view.getUint8(Number(view.getBigUint64(video)))).toBe(4)
    expect(view.getUint8(Number(view.getBigUint64(audio)))).toBe(5)
    expect(view.getUint8(Number(view.getBigUint64(video + 8)))).toBe(6)
  })
})
