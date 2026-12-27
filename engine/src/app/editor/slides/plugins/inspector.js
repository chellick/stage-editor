// A floating tool remains open while you select and edit layers.
const ru = stage.locale === 'ru'
figma.showUI(__html__, { width: 280, height: 222, title: ru ? 'Сетка копий' : 'Repeat grid' })
const last = await figma.clientStorage.getAsync('grid')
function selected() {
  return figma.currentPage.selection.filter(n => n.type !== 'SLIDE' && !n.locked)
}
function describe() {
  const layers = selected()
  const source = layers.length === 1 ? layers[0] : null
  figma.ui.postMessage({
    ru,
    title: source?.name || (ru ? 'Выберите один объект' : 'Select one layer'),
    size: source ? Math.round(source.width) + ' × ' + Math.round(source.height) : '',
    usable: !!source
  })
}
figma.on('selectionchange', describe)
figma.on('documentchange', describe)
figma.ui.onmessage = async input => {
  if (input.type === 'init') {
    figma.ui.postMessage({ grid: last || { columns: 3, rows: 2, gap: 16 } })
    describe()
    return
  }
  const layers = selected()
  if (input.type !== 'repeat' || layers.length !== 1) return
  const source = layers[0]
  const bound = (value, min, max) => Math.min(max, Math.max(min, Math.floor(Number(value) || 0)))
  const columns = bound(input.columns, 1, 10)
  const rows = bound(input.rows, 1, 10)
  const gap = bound(input.gap, 0, 1000)
  const result = [source]
  for (let i = 1; i < columns * rows; i++) {
    const copy = source.clone()
    copy.x = source.x + (i % columns) * (source.width + gap)
    copy.y = source.y + Math.floor(i / columns) * (source.height + gap)
    result.push(copy)
  }
  figma.currentPage.selection = result
  await figma.clientStorage.setAsync('grid', { columns, rows, gap })
  describe()
}
