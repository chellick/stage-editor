let curveCounter = 0
/** Format dynamic visuals without baking the private deck into the player. */
export default function movingStyle(node, media, item) {
  if (item.kind === 'audio') return
  node.style.overflow = 'hidden'
  if (item.window) node.style.clipPath = item.window
  if (item.corners) node.style.borderRadius = item.corners
  if (item.filter) media.style.filter = item.filter
  media.style.objectFit = item.fit ? 'contain' : 'cover'
  if (item.crop) {
    media.style.objectFit = 'fill'
    media.style.transformOrigin = '0 0'
    media.style.transform = item.crop
  } else if (item.turn) {
    const { width, height } = item.box
    media.style.transform = 'rotate(' + item.turn + 'deg)'
    if (Math.abs(item.turn) % 180 === 90)
      Object.assign(media.style, {
        position: 'absolute',
        width: height + 'px',
        height: width + 'px',
        left: (width - height) / 2 + 'px',
        top: (height - width) / 2 + 'px'
      })
  }
  if (item.tint) {
    const tint = document.createElement('div')
    Object.assign(tint.style, {
      position: 'absolute',
      inset: 0,
      pointerEvents: 'none',
      background: item.tint
    })
    node.appendChild(tint)
  }
  if (item.curves) {
    const tag = (name) => document.createElementNS('http://www.w3.org/2000/svg', name)
    const container = tag('svg')
    container.setAttribute('aria-hidden', 'true')
    Object.assign(container.style, {
      position: 'absolute',
      width: '0',
      height: '0',
      pointerEvents: 'none'
    })
    const filter = tag('filter')
    filter.id = 'tones-' + ++curveCounter
    filter.setAttribute('color-interpolation-filters', 'sRGB')
    const transfer = tag('feComponentTransfer')
    for (const [index, channel] of ['R', 'G', 'B'].entries()) {
      const func = tag('feFunc' + channel)
      func.setAttribute('type', 'table')
      func.setAttribute('tableValues', item.curves[index])
      transfer.appendChild(func)
    }
    filter.appendChild(transfer)
    container.appendChild(filter)
    node.appendChild(container)
    media.style.filter = 'url(#' + filter.id + ') ' + (item.filter || '')
  }
}
