import { resolveEditorProfile } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { colorToFill } from '@open-pencil/scene-graph/color'
import { messageStores } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/active-store'

import { connection, writeFlow } from './flow'

export const sizes = {
  flowPhone: [390, 844],
  flowTablet: [834, 1194],
  flowLaptop: [1280, 800],
  flowWeb: [1440, 1024]
} as const
export type Preset = keyof typeof sizes | 'flowApp' | 'flowSite' | 'flowDemo'
const paint = (color: string) => [colorToFill(color)]

/** All example artwork is made of ordinary text, shape and frame layers. */
function example(store: EditorStore, first: SceneNode, second: SceneNode, phone: boolean) {
  const graph = store.graph
  const ink = '#16171B',
    paper = '#F7F7F2',
    lime = '#DAFA62',
    lavender = '#BCA5FF'
  function block(
    parent: SceneNode,
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    cornerRadius = 0
  ) {
    return graph.createNode('RECTANGLE', parent.id, {
      name,
      x,
      y,
      width,
      height,
      cornerRadius,
      fills: paint(color)
    })
  }
  function dot(parent: SceneNode, x: number, y: number, size: number, color: string) {
    graph.createNode('ELLIPSE', parent.id, {
      name: 'Disc',
      x,
      y,
      width: size,
      height: size,
      fills: paint(color)
    })
  }
  function label(
    parent: SceneNode,
    text: string,
    x: number,
    y: number,
    fontSize: number,
    color = ink,
    fontWeight = 500
  ) {
    graph.createNode('TEXT', parent.id, {
      name: text,
      text,
      x,
      y,
      width: parent.width - x,
      height: fontSize * 1.25,
      fontFamily: 'Inter',
      fontWeight,
      fontSize,
      textAutoResize: 'WIDTH_AND_HEIGHT',
      fills: paint(color)
    })
  }
  function button(
    parent: SceneNode,
    name: string,
    x: number,
    y: number,
    width: number,
    color: string,
    fg: string
  ) {
    const height = phone ? 58 : 76
    const node = graph.createNode('FRAME', parent.id, {
      name,
      x,
      y,
      width,
      height,
      cornerRadius: height / 2,
      fills: paint(color)
    })
    label(node, name, phone ? 22 : 30, phone ? 18 : 23, phone ? 17 : 24, fg, 600)
    label(
      node,
      parent === first ? '→' : '←',
      width - (phone ? 48 : 68),
      phone ? 11 : 14,
      phone ? 26 : 36,
      fg
    )
    writeFlow(store, node, {
      ...connection(parent === first ? second.id : first.id),
      effect: 'push',
      direction: parent === first ? 'right' : 'left'
    })
  }
  graph.updateNode(first.id, { fills: paint(paper) })
  graph.updateNode(second.id, { fills: paint(ink) })
  if (phone) {
    label(first, 'FORM', 24, 44, 19, ink, 800)
    label(first, '07 / 12', 306, 47, 15)
    label(first, 'Your rhythm', 22, 106, 43, ink, 650)
    block(first, 'Focus session', 20, 188, 350, 380, lavender, 30)
    for (let i = 0; i < 9; i++) dot(first, 62 + i * 13, 238 + i * 14, 154, i % 2 ? lavender : ink)
    label(first, '01    /    DEEP WORK', 42, 210, 12, ink, 700)
    label(first, '25 min', 42, 507, 25)
    block(first, 'Session progress', 20, 590, 350, 87, '#E8E8E0', 23)
    label(first, 'Daily goal', 40, 606, 15)
    label(first, '3 of 5', 302, 606, 14)
    for (let i = 0; i < 5; i++)
      block(first, 'Step', 40 + 63 * i, 644, 58, 8, i < 3 ? ink : '#CCCCBF', 4)
    button(first, 'Start session', 20, 745, 350, ink, paper)
    label(second, 'FORM', 24, 44, 19, paper, 800)
    label(second, 'Focus', 24, 106, 43, paper, 650)
    dot(second, 25, 224, 340, lime)
    dot(second, 36, 235, 318, ink)
    label(second, '25:00', 86, 339, 79, paper, 550)
    label(second, 'DEEP WORK', 148, 444, 15, lime, 600)
    button(second, 'End session', 20, 745, 350, lime, ink)
  } else {
    for (const [index, screen] of [first, second].entries()) {
      const color = index ? paper : ink
      label(screen, 'Axis®', 72, 45, 38, color, 750)
      label(screen, 'Design office', 647, 59, 20, color)
      label(screen, '0' + (index + 1) + '   /   02', 1260, 59, 20, color)
      block(screen, 'Rule', 72, 128, 1296, 2, color)
      label(screen, index ? 'Radio' : 'Selected', 65, 236, 132, color, 650)
      label(screen, index ? 'System' : 'work', 65, 369, 132, color, 650)
      label(
        screen,
        index ? 'Identity, print and digital' : 'Art direction and design',
        75,
        578,
        25,
        color
      )
      block(screen, 'Poster', 736, 184, 632, 744, index ? lavender : lime)
      for (let i = 0; i < 10; i++) {
        const shape = block(
          screen,
          'Fold',
          827 + 24 * i,
          284 + 14 * i,
          220,
          413,
          i % 2 ? (index ? lavender : lime) : ink,
          108
        )
        graph.updateNode(shape.id, { rotation: index ? 30 : -30 })
      }
      label(screen, index ? 'R–01' : 'A–01', 771, 855, 30)
      button(
        screen,
        index ? 'All projects' : 'View project',
        72,
        835,
        305,
        index ? paper : ink,
        index ? ink : paper
      )
    }
  }
}

/** The same nested layers are editable in all three states. */
function switchExample(store: EditorStore, frames: SceneNode[]) {
  const { graph } = store
  for (const [i, screen] of frames.entries()) {
    const night = i === 2
    const text = night ? 'Night' : 'Day'
    const ink = night ? '#FFE89F' : '#202033'
    graph.updateNode(screen.id, { fills: paint(night ? '#181834' : '#FFF2CC') })
    graph.createNode('TEXT', screen.id, {
      name: 'Mode',
      text,
      x: 36,
      y: 28,
      width: 320,
      height: 56,
      fontFamily: 'Inter',
      fontWeight: 650,
      fontSize: 40,
      textAutoResize: 'WIDTH_AND_HEIGHT',
      fills: paint(ink)
    })
    const dayColor = i === 1 ? '#EA7146' : '#232338'
    const track = graph.createNode('FRAME', screen.id, {
      name: 'Switch',
      x: 204,
      y: 148,
      width: 232,
      height: 124,
      cornerRadius: 62,
      fills: paint(night ? '#6050CD' : dayColor)
    })
    const size = i === 1 ? 116 : 100
    graph.createNode('ELLIPSE', track.id, {
      name: 'Thumb',
      x: (night ? 170 : 62) - size / 2,
      y: 62 - size / 2,
      width: size,
      height: size,
      fills: paint(night ? '#FFE89F' : '#FFFFFF')
    })
    const toggle = {
      ...connection(frames[night ? 0 : 2].id),
      effect: 'smart',
      seconds: 0.42,
      easing: 'both'
    } as const
    writeFlow(store, track, [
      { ...toggle, trigger: 'click' },
      ...(i === 0
        ? [{ ...toggle, target: frames[1].id, trigger: 'hover' as const, seconds: 0.16 }]
        : []),
      { ...toggle, trigger: 'key', key: 32 }
    ])
  }
}

export function addScreens(store: EditorStore, preset: Preset) {
  const { graph, state } = store
  if (!resolveEditorProfile(state).edits) return
  const t = messageStores.stage.get()
  const page = state.currentPageId
  const app = preset === 'flowApp',
    site = preset === 'flowSite'
  const spec = {
    ...sizes,
    flowApp: sizes.flowPhone,
    flowSite: sizes.flowWeb,
    flowDemo: [640, 420]
  }[preset]
  const [width, height] = spec
  const existing = graph.getChildren(page).map((n) => graph.getAbsoluteBounds(n.id))
  const x = existing.length
    ? Math.round(existing.reduce((max, b) => Math.max(max, b.x + b.width), -Infinity)) + 128
    : 0
  const y = existing.length
    ? Math.round(existing.reduce((min, b) => Math.min(min, b.y), Infinity))
    : 0
  let names = [t[preset] + ' ' + (existing.length + 1)]
  if (app) names = ['Home', 'Focus']
  if (preset === 'flowDemo') names = ['Day', 'Hover', 'Night']
  if (site) names = ['Work', 'Project']
  const taken = new Set(graph.getChildren(page).map((n) => n.name))
  names = names.map((name) => {
    if (!taken.has(name)) return name
    let i = 2
    while (taken.has(name + ' ' + i)) i++
    return name + ' ' + i
  })
  const end = x + width * names.length + 128 * (names.length - 1)
  store.recordEdit({ label: t.flowScreen, selection: 'restore', ownStep: true }, () => {
    const frames = names.map((name, i) =>
      graph.createNode('FRAME', page, {
        name,
        x: x + (width + 128) * i,
        y,
        width,
        height,
        clipsContent: true,
        fills: paint('#FFFFFF')
      })
    )
    if (preset === 'flowDemo') switchExample(store, frames)
    if (app || site) example(store, frames[0], frames[1], app)
    store.setTool('SELECT')
    store.select([frames[0].id])
  })
  // Keep the previous screen in view when connecting a new blank frame.
  const neighbor =
    names.length === 1
      ? existing.find((b) => Math.abs(x - b.x - b.width - 128) <= 1 && Math.abs(y - b.y) < 1)
      : undefined
  store.zoomToBounds(neighbor?.x ?? x, y, end, y + Math.max(height, neighbor?.height ?? 0), {
    maxZoom: 1,
    insets: { top: 80, right: 54, bottom: 112, left: 54 }
  })
  store.requestRender()
}
