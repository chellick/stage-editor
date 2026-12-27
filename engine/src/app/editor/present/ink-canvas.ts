import { strokeWidth, svgPath, type Board, type Mark } from './ink'

const paths = new WeakMap<Mark, Path2D>()
function path(mark: Mark) {
  let cached = paths.get(mark)
  if (!cached) {
    cached = new Path2D(svgPath(mark))
    paths.set(mark, cached)
  }
  return cached
}
export function fit(board: Board, width: number, height: number) {
  const scale = Math.min(width / board.width, height / board.height)
  return { x: (width - board.width * scale) / 2, y: (height - board.height * scale) / 2, scale }
}

/** Projection and speaker preview share one slide coordinate space. A moving
 * pointer repaints the annotation canvas only and leaves the scene untouched. */
export function drawInk(canvas: HTMLCanvasElement, board: Board) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = canvas
  ctx.clearRect(0, 0, width, height)
  const { x, y, scale } = fit(board, width, height)
  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, x, y)
  ctx.beginPath()
  ctx.rect(0, 0, board.width, board.height)
  ctx.clip()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const mark of board.strokes) {
    ctx.globalAlpha = mark.highlight ? 0.48 : 1
    ctx.strokeStyle = mark.color
    ctx.lineWidth = strokeWidth(mark, board.width)
    ctx.stroke(path(mark))
  }
  ctx.globalAlpha = 1
  const dot = board.pointer
  if (dot) {
    const unit = board.width / 1920
    if (board.tool === 'spot') {
      const shade = ctx.createRadialGradient(dot.x, dot.y, 148 * unit, dot.x, dot.y, 170 * unit)
      shade.addColorStop(0, 'rgba(0,0,0,0)')
      shade.addColorStop(1, 'rgba(0,0,0,.76)')
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, board.width, board.height)
    } else if (board.tool === 'laser') {
      ctx.fillStyle = board.color
      ctx.shadowColor = board.color
      ctx.shadowBlur = 14 * unit * scale
      ctx.beginPath()
      ctx.arc(dot.x, dot.y, 10 * unit, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2 * unit
      ctx.stroke()
    }
  }
  ctx.restore()
}
