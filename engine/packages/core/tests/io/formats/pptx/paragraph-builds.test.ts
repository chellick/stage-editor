import { expect, test } from 'bun:test'

import { strToU8, zipSync } from 'fflate'

import { slideRows, timedBuild } from '@open-pencil/scene-graph/slides'
import { textListItems } from '@open-pencil/scene-graph/text'
import { expectDefined } from '@open-pencil/test-support/assert'

import { renderNodesToPPTX } from '#core/io/formats/pptx/export'
import { readPPTXDocument } from '#core/io/formats/pptx/import'
import { DRAWING, PPT, REL, REL_PART } from '#core/io/formats/pptx/opc'

const words = ['Recruit the team', 'Design a pilot', 'Set a launch date']
function presentation(ranges: number[][]) {
  const ns = ' xmlns:p="' + PPT + '" xmlns:r="' + REL + '" xmlns:a="' + DRAWING + '"'
  const paragraphs = words
    .map(
      (word, i) =>
        '<a:p><a:pPr marL="342900" indent="-342900"><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:rPr sz="2200" b="' +
        Number(i === 0) +
        '"/><a:t>' +
        word +
        '</a:t></a:r></a:p>'
    )
    .join('')
  const effects = ranges
    .map(([from, to], i) => {
      const id = 10 + 3 * i
      return (
        '<p:par><p:cTn id="' +
        id +
        '"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>' +
        '<p:par><p:cTn id="' +
        (id + 1) +
        '" nodeType="clickEffect" presetID="10" presetClass="entr"><p:stCondLst><p:cond delay="' +
        i * 60 +
        '"/></p:stCondLst>' +
        '<p:childTnLst><p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="' +
        (id + 2) +
        '" dur="' +
        (450 + i * 50) +
        '"/><p:tgtEl>' +
        '<p:spTgt spid="4"><p:txEl><p:pRg st="' +
        from +
        '" end="' +
        to +
        '"/></p:txEl></p:spTgt></p:tgtEl>' +
        '</p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>'
      )
    })
    .join('')
  const content =
    '<p:sld' +
    ns +
    '><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr name="Steps" id="4"/><p:nvPr/></p:nvSpPr>' +
    '<p:spPr><a:xfrm><a:off x="320000" y="2140000"/><a:ext cx="8000000" cy="3200000"/></a:xfrm></p:spPr>' +
    '<p:txBody><a:bodyPr/><a:lstStyle/>' +
    paragraphs +
    '</p:txBody></p:sp></p:spTree></p:cSld>' +
    '<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst>' +
    '<p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>' +
    effects +
    '</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing></p:sld>'
  const data = zipSync({
    'ppt/presentation.xml': strToU8(
      '<p:presentation' + ns + '><p:sldIdLst><p:sldId r:id="r1"/></p:sldIdLst></p:presentation>'
    ),
    'ppt/_rels/presentation.xml.rels': strToU8(
      '<Relationships xmlns="' +
        REL_PART +
        '"><Relationship Id="r1" Type="' +
        REL +
        '/slide" Target="slides/slide1.xml"/></Relationships>'
    ),
    'ppt/slides/slide1.xml': strToU8(content)
  })
  return readPPTXDocument({ data })
}

test('disjoint PowerPoint paragraph builds get independent editable targets, numbering, order and timing', async () => {
  let graph = presentation([
    [0, 0],
    [1, 1],
    [2, 2]
  ])
  for (let round = 0; round < 2; round++) {
    const page = graph.getPages()[0]
    const [slide] = slideRows(graph, page.id).flat()
    const steps = timedBuild(graph, slide.id)
    expect(steps.map((s) => s.onClick)).toEqual([true, true, true])
    const layers = steps.flatMap((s) => s.layers)
    expect(layers.map((l) => l.start)).toEqual([0, 0.06, 0.12])
    expect(layers.map((l) => l.seconds)).toEqual([0.45, 0.5, 0.55])
    const current = graph
    const text = layers.map((l) => expectDefined(current.getNode(l.id)))
    expect(text.map((t) => t.text)).toEqual(words)
    expect(text.map((n) => textListItems(n.text, n.textParagraphs)[0].marker)).toEqual([
      '1.',
      '2.',
      '3.'
    ])
    expect(text[1].y).toBeGreaterThan(text[0].y)
    if (round === 1) break
    graph = readPPTXDocument({
      data: expectDefined(await renderNodesToPPTX(graph, page.id, [slide.id]))
    })
  }
})
test('overlapping or invalid ranges keep their text as one layer without duplicating paragraphs', () => {
  for (const ranges of [
    [
      [0, 1],
      [1, 2]
    ],
    [[0, 99]],
    [[1, 0]]
  ]) {
    const graph = presentation(ranges)
    const [slide] = slideRows(graph, graph.getPages()[0].id).flat()
    expect(graph.getChildren(slide.id).map((n) => n.text)).toEqual([words.join('\n')])
  }
})
