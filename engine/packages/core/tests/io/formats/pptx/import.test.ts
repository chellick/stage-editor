import { describe, expect, test } from 'bun:test'

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import PptxGenJS from 'pptxgenjs'

import { BUILTIN_IO_FORMATS, IORegistry, renderNodesToPPTX } from '@open-pencil/core/io'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { Fill, SceneGraph } from '@open-pencil/scene-graph'
import { computeImageHash, videoAssetKey } from '@open-pencil/scene-graph/images'
import {
  createSlide,
  defaultLayerAnimation,
  defaultSlideMedia,
  defaultSlideTransition,
  readSlideMedia,
  slideRows,
  withSlideMedia
} from '@open-pencil/scene-graph/slides'
import { expectDefined } from '@open-pencil/test-support/assert'
import { readFixtureBytes } from '@open-pencil/test-support/paths'

import { createDocumentGraph } from '#core/editor/document-settings'
import { readPPTXDocument } from '#core/io/formats/pptx/import'
import { DRAWING, PPT, REL, REL_PART, xml } from '#core/io/formats/pptx/opc'

import { TINY_PNG } from './export/helpers'

function slides(graph: SceneGraph) {
  return slideRows(graph, graph.getPages()[0].id).flat()
}

const ns = 'xmlns:p="' + PPT + '" xmlns:r="' + REL + '" xmlns:a="' + DRAWING + '"'
const slide = (shapes: string, tail = '') =>
  '<p:sld ' + ns + '><p:cSld><p:spTree>' + shapes + '</p:spTree></p:cSld>' + tail + '</p:sld>'
const xfrm = '<a:xfrm><a:off x="63500" y="127000"/><a:ext cx="6350000" cy="1270000"/></a:xfrm>'

function relationships(...entries: string[][]) {
  return (
    '<Relationships xmlns="' +
    REL_PART +
    '">' +
    entries
      .map(
        ([key, type, file]) =>
          '<Relationship Id="' + key + '" Type="' + REL + '/' + type + '" Target="' + file + '"/>'
      )
      .join('') +
    '</Relationships>'
  )
}

function fixture() {
  const shape =
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:nvPr><p:ph type="title" idx="1"/></p:nvPr></p:nvSpPr>'
  const parts = {
    'ppt/presentation.xml':
      '<p:presentation ' +
      ns +
      '><p:sldIdLst><p:sldId r:id="b"/><p:sldId r:id="a"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
    'ppt/_rels/presentation.xml.rels': relationships(
      ['a', 'slide', 'slides/slide1.xml'],
      ['b', 'slide', 'slides/slide2.xml']
    ),
    'ppt/slides/slide2.xml': slide(
      shape +
        '<p:spPr/><p:txBody><a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0"/><a:p><a:r><a:t>First</a:t></a:r></a:p></p:txBody></p:sp>',
      '<p:transition advTm="2500"/>'
    ),
    'ppt/slides/_rels/slide2.xml.rels': relationships([
      'rId1',
      'slideLayout',
      '../slideLayouts/title.xml'
    ]),
    'ppt/slideLayouts/title.xml':
      '<p:sldLayout ' +
      ns +
      '><p:cSld><p:spTree>' +
      shape +
      '<p:spPr>' +
      xfrm +
      '</p:spPr></p:sp></p:spTree></p:cSld></p:sldLayout>',
    'ppt/slideLayouts/_rels/title.xml.rels': relationships([
      'rId2',
      'slideMaster',
      '../slideMasters/master.xml'
    ]),
    'ppt/slideMasters/master.xml':
      '<p:sldMaster ' +
      ns +
      '><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></p:bgPr></p:bg><p:spTree/></p:cSld><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4800" b="1"/></a:lvl1pPr></p:titleStyle></p:txStyles></p:sldMaster>',
    'ppt/slideMasters/_rels/master.xml.rels': relationships(['th', 'theme', '../theme/colors.xml']),
    'ppt/theme/colors.xml':
      '<a:theme ' +
      ns +
      '><a:themeElements><a:clrScheme><a:accent1><a:srgbClr val="FF0000"/></a:accent1></a:clrScheme></a:themeElements></a:theme>',
    'ppt/slides/slide1.xml': slide(
      '<p:grpSp><p:grpSpPr>' +
        xfrm.replace('</a:xfrm>', '<a:chOff x="20" y="40"/><a:chExt cx="100" cy="100"/></a:xfrm>') +
        '</p:grpSpPr><p:sp><p:spPr><a:xfrm><a:off x="30" y="45"/><a:ext cx="20" cy="50"/></a:xfrm><a:prstGeom prst="ellipse"/><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill></p:spPr></p:sp></p:grpSp>',
      '<p:transition spd="med"><p:push dir="l"/></p:transition>'
    )
  }
  return zipSync(
    Object.fromEntries(Object.entries(parts).map(([key, value]) => [key, strToU8(value)]))
  )
}

describe('PowerPoint import', () => {
  test('reads slide order, inherited placeholder geometry, master styles, groups and incoming transitions', async () => {
    const registry = new IORegistry(BUILTIN_IO_FORMATS)
    const { graph, sourceFormat } = await registry.readDocument({
      name: 'Title.PPTX',
      data: fixture()
    })
    expect(sourceFormat).toBe('pptx')
    expect(graph.documentKind).toBe('slides')
    const [first, second] = slides(graph)
    expect(first.fills[0].color).toMatchObject({ r: 1, g: 0, b: 0 })
    expect(first.slide?.transition).toMatchObject({
      style: 'PUSH_FROM_RIGHT',
      duration: 0.75,
      timing: { type: 'AFTER_DELAY', delay: 2.5 }
    })
    const [text] = graph.getChildren(first.id)
    expect(text).toMatchObject({
      type: 'TEXT',
      text: 'First',
      name: 'Title',
      fontWeight: 700,
      fontSize: 96
    })
    expect(text.x).toBeCloseTo(10)
    expect(text.y).toBeCloseTo(20)
    const [group] = graph.getChildren(second.id)
    const [dot] = graph.getChildren(group.id)
    expect(dot.type).toBe('ELLIPSE')
    expect(dot.x).toBeCloseTo(100)
    expect(dot.y).toBeCloseTo(10)
    expect(dot.width).toBeCloseTo(200)
  })

  test('reads an independent package with editable rich text, links, notes, tables and hidden slides', async () => {
    const doc = new PptxGenJS()
    doc.layout = 'LAYOUT_WIDE'
    const page = doc.addSlide()
    page.addText(
      [
        { text: 'Hello ' },
        { text: 'world', options: { bold: true, hyperlink: { url: 'https://example.org/' } } }
      ],
      { x: 1, y: 1, w: 6, h: 1, margin: 0, fontSize: 30 }
    )
    page.addTable(
      [
        [{ text: 'A' }, { text: 'B' }],
        [{ text: '1' }, { text: '2' }]
      ],
      { x: 1, y: 3, w: 5, h: 2 }
    )
    page.addNotes('Line 1\nLine 2')
    const hidden = doc.addSlide()
    hidden.hidden = true
    const graph = readPPTXDocument({
      data: new Uint8Array((await doc.write({ outputType: 'arraybuffer' })) as ArrayBuffer)
    })
    const [first, second] = slides(graph)
    expect(second.slide?.skipped).toBe(true)
    expect(first.slide?.notes).toBe('Line 1\nLine 2')
    const [heading, table] = graph.getChildren(first.id)
    expect(heading.text).toBe('Hello world')
    expect(heading.styleRuns[0]).toMatchObject({
      start: 6,
      style: { fontWeight: 700, hyperlink: { type: 'URL', value: 'https://example.org/' } }
    })
    expect(
      graph
        .getChildren(table.id)
        .flatMap((cell) => graph.getChildren(cell.id))
        .map((node) => node.text)
    ).toEqual(['A', 'B', '1', '2'])
  })

  test('rejects broken packages and entity declarations', () => {
    expect(() => readPPTXDocument({ data: zipSync({}) })).toThrow('not a PowerPoint')
    expect(() => xml(strToU8('<!DOCTYPE root><root/>'))).toThrow('XML declaration')
  })

  test('native clips share one binary and retain playback, timing and layer names after PPTX → deck', async () => {
    const graph = createDocumentGraph('slides', 'light')
    const [first] = slides(graph)
    const next = createSlide(graph, expectDefined(first.parentId, 'row'))
    const bytes = readFixtureBytes('media/red-blue.webm')
    const hash = computeImageHash(bytes)
    const imageHash = computeImageHash(TINY_PNG)
    graph.images.set(videoAssetKey(hash), bytes)
    graph.images.set(imageHash, TINY_PNG)
    const media = {
      ...defaultSlideMedia(hash),
      mime: 'video/webm',
      duration: 3,
      start: 0.5,
      end: 2.25,
      muted: true,
      loop: true,
      volume: 0.7,
      rate: 1.5,
      autoplay: true
    }
    const fill: Fill = {
      ...first.fills[0],
      imageHash,
      type: 'VIDEO',
      videoHash: hash,
      imageScaleMode: 'FILL'
    }
    graph.updateNode(first.id, {
      fills: [fill],
      pluginData: withSlideMedia(first, media),
      slide: {
        skipped: false,
        notes: 'Video demo',
        transition: {
          ...defaultSlideTransition(),
          style: 'SMART_ANIMATE',
          duration: 0.65,
          timing: { type: 'AFTER_DELAY', delay: 3 }
        }
      }
    })
    const imageTransform = { m00: 0.5, m01: 0, m02: 0.25, m10: 0, m11: 0.5, m12: 0.125 }
    const animation = defaultLayerAnimation(1)
    graph.createNode('RECTANGLE', next.id, {
      name: 'Video "A" & B',
      width: 320,
      height: 180,
      x: 32,
      y: 100,
      fills: [{ ...fill, imageScaleMode: 'CROP', imageTransform }],
      pluginData: withSlideMedia(next, { ...media, autoplay: false }),
      animation
    })
    const data = expectDefined(
      await renderNodesToPPTX(graph, graph.getPages()[0].id, [first.id, next.id]),
      'export'
    )
    const parts = unzipSync(data)
    const assets = Object.entries(parts).filter(([key]) => key.endsWith('.webm'))
    expect(assets).toHaveLength(1)
    expect([...assets[0][1]]).toEqual([...bytes])
    expect(strFromU8(parts['ppt/slides/slide1.xml'])).toContain('<a:videoFile r:link=')
    expect(strFromU8(parts['ppt/slides/slide1.xml'])).toContain('<p14:media r:embed=')
    expect(strFromU8(parts['ppt/slides/slide2.xml'])).toContain('<p159:morph')
    expect(strFromU8(parts['ppt/slides/slide2.xml'])).toContain('<p:fade')
    const imported = readPPTXDocument({ data })
    const [a, b] = slides(imported)
    expect(a.slide).toEqual(first.slide)
    expect(readSlideMedia(a)).toEqual(media)
    const [movie] = imported.getChildren(b.id)
    expect(movie.name).toBe('Video "A" & B')
    expect(movie.animation).toEqual(animation)
    expect(a.fills[0].imageScaleMode).toBe('FILL')
    expect(movie.fills[0].imageScaleMode).toBe('CROP')
    expect(movie.fills[0].imageTransform).toEqual(imageTransform)
    expect(readSlideMedia(movie)).toEqual({ ...media, autoplay: false })
    await initCodec()
    const saved = await parseFigFile((await exportFigFile(imported)).slice().buffer as ArrayBuffer)
    expect(saved.images.get(videoAssetKey(hash))).toEqual(bytes)
    expect(readSlideMedia(slides(saved)[0])).toEqual(media)
  }, 30000)
})
