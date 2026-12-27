// Build an editable table of contents with links. Works over all grid rows.
// Only layers carrying this plugin's own tag are removed during a refresh.
const tag = 'chapter-map'
const mine = (node: BaseNode) => node.getPluginData(tag) === '1'
function mark<T extends BaseNode>(node: T): T {
  node.setPluginData(tag, '1')
  return node
}
const ru = stage.locale === 'ru'
const regular: FontName = { family: 'Inter', style: 'Regular' }
const bold: FontName = { family: 'Inter', style: 'Bold' }
const styles = {
  Ink: { paper:'#0D1824', ink:'#F7F9FD', soft:'#A7B7C7', line:'#344659', accent:'#A1EFC6' },
  Paper: { paper:'#F6F4ED', ink:'#15191B', soft:'#4F5654', line:'#D1CEC5', accent:'#9C311E' },
  Cobalt: { paper:'#1E3BBC', ink:'#FFFFFF', soft:'#E8EFFF', line:'#5772EA', accent:'#E1FF64' }
}
type Palette = typeof styles.Ink
const colors = (hex: string) => [figma.util.solidPaint(hex)]
const number = (n: number) => String(n).padStart(2, '0')
const compact = (s: string) => s.replace(/\s+/gu, ' ').trim()

figma.parameters.on('input', ({ key, query, result }) => {
  if (key === 'heading' && query.length > 80) {
    result.setError(ru ? 'Максимум 80 знаков' : 'At most 80 characters')
    return
  }
  const options = key === 'palette'
    ? Object.keys(styles)
    : ru ? ['Содержание','Программа','Обзор'] : ['Contents','Agenda','Overview']
  result.setSuggestions(options.filter(s => s.toLowerCase().includes(query.toLowerCase())))
})

function titleOf(slide: SlideNode, n: number): string {
  let best = ''
  let score = -1
  for (const layer of slide.findAllWithCriteria({types:['TEXT']})) {
    if (!layer.visible || layer.opacity <= 0) continue
    const text = compact(layer.characters)
    if (!text || /^\d+$/.test(text)) continue
    const size = typeof layer.fontSize === 'number' ? layer.fontSize : 16
    if (size > score) { best = text; score = size }
  }
  return best || compact(slide.name) || (ru ? 'Слайд ' : 'Slide ') + n
}

function clearGenerated(pages: SlideNode[]) {
  for (const page of pages) {
    if (page.locked) throw Error(ru ? 'Снимите блокировку оглавления' : 'Unlock the generated pages first')
    const owned = page.children.filter(mine)
    if (owned.some(x => x.locked)) throw Error(ru ? 'Снимите блокировку слоёв' : 'Unlock the generated layers first')
    if (owned.length === page.children.length && !stage.getNotes(page).trim()) page.remove()
    else {
      for (const layer of owned) layer.remove()
      page.setPluginData(tag, '')
    }
  }
}

function label(title: string, fontName: FontName, fontSize: number, x: number, midY: number, width: number, color: string) {
  const node = mark(figma.createText())
  node.fontName = fontName
  node.fontSize = fontSize
  node.letterSpacing = {unit:'PERCENT', value:-2}
  const text = Array.from(compact(title))
  node.characters = text.length > 150 ? text.slice(0,149).join('')+'…' : text.join('')
  if (node.width > width) {
    let a = 0, b = Math.min(150,text.length)
    while (b - a > 1) {
      const m = (a + b) >> 1
      node.characters = text.slice(0,m).join('')+'…'
      if (node.width <= width) a = m
      else b = m
    }
    node.characters = text.slice(0,a).join('').trimEnd()+'…'
  }
  node.x = x
  node.y = midY - node.height / 2
  node.fills = colors(color)
  node.name = node.characters
  return node
}
function line(x: number, y: number, width: number, height: number, color: string) {
  const node = mark(figma.createRectangle())
  node.resize(width, height)
  node.fills = colors(color)
  node.x = x
  node.y = y
  return node
}

function drawPage(page: SlideNode, pages: SlideNode[], index: number, visible: SlideNode[], heading: string, palette: Palette) {
  stage.setCurrentSlide(page)
  const {width:w, height:h} = page
  const side = w / 16
  const base = h / 1080
  const area = w - 2*side
  page.name = heading + (pages.length>1 ? ' · '+number(index+1) : '')
  page.fills = colors(palette.paper)
  line(side, 98*base, 85*base, 9*base, palette.accent)
  label(heading,bold,96*base,side,195*base,area*0.78,palette.ink)
  const head = number(index+1)+'   /   '+number(pages.length)
  label(head,regular,32*base,w-side-155*base,204*base,170*base,palette.soft)
  const start = index*6
  const items = visible.slice(start,start+6)
  const top = 302*base
  const spacing = Math.min(183,636/items.length)*base
  for (const [i, slide] of items.entries()) {
    const y = top + spacing*i
    const mid = y+spacing/2
    const row = line(side,y,area,spacing,palette.paper)
    row.name = 'Link · '+slide.name
    const n = label(number(start+i+1),regular,36*base,side+5,mid,110*base,palette.accent)
    const title = label(titleOf(slide,start+i+1),regular,51*base,side+154*base,mid,area-265*base,palette.ink)
    const arrow = label('↗',regular,48*base,w-side-62*base,mid,64*base,palette.accent)
    const separator = line(side,y,area,2*base,palette.line)
    const group = mark(figma.group([row,separator,n,title,arrow],page))
    group.name = '↗ '+title.characters
    stage.setLink(group,slide)
  }
  line(side,top+spacing*items.length,area,2*base,palette.line)
  if (index>0) stage.setLink(label(ru?'← Назад':'← Back',bold,28*base,side,1004*base,200*base,palette.accent),pages[index-1])
  if (index+1<pages.length) stage.setLink(label(ru?'Далее →':'Next →',bold,28*base,w-side-158*base,1004*base,180*base,palette.accent),pages[index+1])
}

figma.on('run',async ({command,parameters})=>{
  const all=figma.getSlideGrid().flat()
  const previous=all.filter(mine)
  const visible=all.filter(page=>!mine(page)&&!page.isSkippedSlide)
  if (!visible.length) throw Error(ru?'Нужно хотя бы одно видимое содержимое':'Add at least one visible slide.')
  if (command==='clean') {
    stage.setCurrentSlide(visible[0])
    clearGenerated(previous)
    figma.closePlugin(ru?'Удалено страниц оглавления · '+previous.length:'Navigation pages removed · '+previous.length)
    return
  }
  if (visible.length>120) throw Error(ru?'Лимит примера — 120 слайдов':'The starter plugin supports up to 120 slides.')
  const heading = compact(String(parameters?.heading || (ru?'Содержание':'Contents')))
  const spec = String(parameters?.palette || 'Ink')
  const palette = spec==='Paper'?styles.Paper:spec==='Cobalt'?styles.Cobalt:styles.Ink
  await Promise.all([figma.loadFontAsync(regular),figma.loadFontAsync(bold)])
  clearGenerated(previous)
  const pages=Array.from({length:Math.ceil(visible.length/6)},(_,i)=>mark(figma.createSlide(0,i)))
  pages.forEach((page,i)=>drawPage(page,pages,i,visible,heading,palette))
  stage.setCurrentSlide(pages[0])
  figma.currentPage.selection=[]
  figma.closePlugin((ru?'Ссылок в оглавлении · ':'Linked slides · ')+visible.length)
})
