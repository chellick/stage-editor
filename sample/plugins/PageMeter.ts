// Stage · Page meter. Import this file directly from the plugin menu.
// Running it again refreshes the bar, including after reordering slides.
type Meter = { color: string; thickness: number; key: string }
const meter: Meter = { color: '#ff5c16', thickness: 7, key: 'stage-progress' }
const pages: SlideNode[] = figma.getSlideGrid().flat()
const visible = pages.filter(page => !page.isSkippedSlide)
let number = 0
for (const page of pages) {
  const prior = page.children.find(node => node.getPluginData(meter.key) === '1')
  if (page.locked || prior?.locked) {
    if (!page.isSkippedSlide) number++
    continue
  }
  if (page.isSkippedSlide) {
    prior?.remove()
    continue
  }
  number++
  const bar = prior?.type === 'RECTANGLE' ? prior : figma.createRectangle()
  if (!prior || bar !== prior) page.appendChild(bar)
  bar.name = 'Progress ' + number + ' / ' + visible.length
  bar.setPluginData(meter.key, '1')
  bar.fills = [figma.util.solidPaint(meter.color)]
  bar.resize(page.width * number / visible.length, meter.thickness)
  bar.x = 0
  bar.y = page.height - meter.thickness
}
figma.closePlugin('Progress · ' + visible.length)
