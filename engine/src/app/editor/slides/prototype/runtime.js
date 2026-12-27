// The presentation and a downloaded standalone HTML file run the same player.
// All frame resources resolve through the embedding document's local image map.
export default function mountPrototype(node, data, url, publish) {
  const TOOLS_IDLE_MS = 1600
  const HINT_MS = 660
  const { frames, start } = data
  const origin = frames[start]
  const width = origin.width
  const height = origin.height
  const ru = document.documentElement.lang.startsWith('ru')
  const history = []
  const cache = new Map()
  const abort = new AbortController()
  let stack = [{ id: start, x: 0, y: 0 }]
  let revision = 0
  let enabled = false
  let ready = false
  let timer = 0
  let deadline = 0
  let automatic
  let animation = 0
  let hintTimer = 0
  let toolsTimer = 0
  let moves = 0
  let pointer
  let swipedUntil = 0
  const px = (v) => v + 'px'
  const clamp = (n, limit) => Math.min(limit, Math.max(0, n))
  const state = () => stack.at(-1)
  const frame = () => frames[state().id]
  function make(tag, name, holder = node) {
    const element = document.createElement(tag)
    element.className = name
    holder.append(element)
    return element
  }
  function listen(element, type, listener) {
    element.addEventListener(type, listener, { signal: abort.signal })
  }
  node.classList.add('stage-prototype')
  node.dataset.slot = 'live-control'
  node.tabIndex = 0
  node.setAttribute('role', 'group')
  node.setAttribute('aria-label', origin.name)
  const view = make('div', 'proto-view')
  view.style.width = px(width)
  view.style.height = px(height)
  const canvas = make('canvas', 'proto-drawing', view)
  const scale = Math.min(2, 1920 / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  const zones = make('div', 'proto-zones', view)
  const tools = make('div', 'proto-tools')

  function button(name, path, action) {
    const element = make('button', '', tools)
    element.setAttribute('aria-label', name)
    element.title = name
    element.type = 'button'
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    const line = document.createElementNS(svg.namespaceURI, 'path')
    line.setAttribute('d', path)
    svg.append(line)
    element.append(svg)
    element.onclick = action
    return element
  }
  const back = button(ru ? 'Назад' : 'Back', 'M19 12H5m7-7-7 7 7 7', () => go({ kind: 'back' }))
  const reset = button(ru ? 'Начать сначала' : 'Restart', 'M3 11a9 9 0 1 1 2.65 7M3 4v7h7', () =>
    go({ kind: 'reset' })
  )
  const hint = button(
    ru ? 'Показать активные области' : 'Show hotspots',
    'M3 3l7 17 2-8 8-2L3 3zm10 10 7 7',
    hints
  )
  hint.disabled = !data.hints
  function wake() {
    node.dataset.tools = ''
    clearTimeout(toolsTimer)
    toolsTimer = setTimeout(() => delete node.dataset.tools, TOOLS_IDLE_MS)
  }
  listen(node, 'pointermove', wake)
  listen(node, 'pointerleave', () => delete node.dataset.tools)
  function hints() {
    if (!data.hints) return
    clearTimeout(hintTimer)
    zones.classList.add('is-hinted')
    hintTimer = setTimeout(() => zones.classList.remove('is-hinted'), HINT_MS)
  }
  function fit() {
    const k = (data.fit === 'FILL' ? Math.max : Math.min)(
      node.clientWidth / width,
      node.clientHeight / height
    )
    view.style.transform =
      'translate(' +
      px((node.clientWidth - width * k) / 2) +
      ',' +
      px((node.clientHeight - height * k) / 2) +
      ') scale(' +
      k +
      ')'
  }
  const resize = new ResizeObserver(fit)
  resize.observe(node)
  fit()

  function layout(s) {
    const f = frames[s.id]
    const k = Math.min(width / f.width, height / f.height, s.overlay ? 1 : Infinity)
    const w = f.width * k,
      h = f.height * k
    let x = (width - w) / 2,
      y = (height - h) / 2
    if (s.overlay) {
      if (f.position === 'MANUAL') {
        x = s.left
        y = s.top
      }
      if (f.position.startsWith('TOP')) y = 0
      if (f.position.startsWith('BOTTOM')) y = height - h
      if (f.position.endsWith('LEFT')) x = 0
      if (f.position.endsWith('RIGHT')) x = width - w
    }
    return { f, k, w, h, x, y }
  }
  function decoded(hash) {
    let entry = cache.get(hash)
    if (!entry) {
      const image = new Image()
      image.src = url(hash)
      entry = { image, ready: image.decode() }
      cache.set(hash, entry)
    }
    return entry.ready
  }
  function scene(states = stack) {
    for (const s of states) {
      const { x, y, w, h, k, f } = layout(s)
      if (s.overlay) {
        ctx.fillStyle = 'rgba(0,0,0,.32)'
        ctx.fillRect(0, 0, width, height)
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      const image = cache.get(f.image)?.image
      if (image?.naturalWidth)
        ctx.drawImage(image, x - s.x * k, y - s.y * k, f.contentWidth * k, f.contentHeight * k)
      ctx.restore()
    }
  }
  // Pair siblings once. Drawing a frame only interpolates numbers and already decoded images.
  function smartTransition(from, to) {
    const a = layout(from),
      b = layout(to)
    if (!a.f.layers?.length || !b.f.layers?.length || !!from.overlay !== !!to.overlay) return
    const tree = (layers) => {
      const byIndex = layers.map((layer) => ({ layer, children: new Map() }))
      const roots = new Map()
      for (const entry of byIndex) {
        const { parent, slot } = entry.layer
        const siblings = parent < 0 ? roots : byIndex[parent].children
        siblings.set(slot, entry)
      }
      return roots
    }
    const empty = new Map()
    function match(left, right) {
      const pairs = []
      for (const slot of new Set([...right.keys(), ...left.keys()])) {
        const old = left.get(slot),
          next = right.get(slot)
        const source = old ?? next,
          target = next ?? old
        const l = source.layer,
          r = target.layer
        const delta = r.angle - l.angle
        pairs.push({
          l,
          r,
          alpha0: old ? l.alpha : 0,
          alpha1: next ? r.alpha : 0,
          turn: Math.atan2(Math.sin(delta), Math.cos(delta)),
          children: match(source.children ?? empty, target.children ?? empty)
        })
      }
      return pairs
    }
    const roots = match(tree(a.f.layers), tree(b.f.layers))
    const transparent = [0, 0, 0, 0]
    function texture(layer, w, h, opacity) {
      if (!layer.image || opacity <= 0) return
      const img = cache.get(layer.image)?.image
      if (!img?.naturalWidth) return
      const [x, y, iw, ih] = layer.inset ?? [0, 0, layer.w, layer.h]
      const sx = layer.w ? w / layer.w : 1,
        sy = layer.h ? h / layer.h : 1
      const base = ctx.globalAlpha
      ctx.globalAlpha = base * opacity
      ctx.drawImage(img, x * sx, y * sy, iw * sx, ih * sy)
      ctx.globalAlpha = base
    }
    return (progress) => {
      const t = clamp(progress, 1)
      const lerp = (x, y) => x + (y - x) * progress
      const blend = (x, y) => x + (y - x) * t
      function paint(pairs) {
        for (const { l, r, alpha0, alpha1, turn, children } of pairs) {
          const alpha = blend(alpha0, alpha1)
          if (alpha <= 0) continue
          const w = Math.max(0, lerp(l.w, r.w)),
            h = Math.max(0, lerp(l.h, r.h))
          ctx.save()
          ctx.globalAlpha *= alpha
          ctx.translate(lerp(l.x, r.x) + w / 2, lerp(l.y, r.y) + h / 2)
          ctx.rotate(l.angle + turn * progress)
          ctx.translate(-w / 2, -h / 2)
          const clip = t < 0.5 ? l.clip : r.clip
          if (l.fill || r.fill || clip) {
            ctx.beginPath()
            if (l.oval && r.oval) ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
            else
              ctx.roundRect(
                0,
                0,
                w,
                h,
                l.radii.map((v, i) => Math.max(0, lerp(v, r.radii[i])))
              )
            if (l.fill || r.fill) {
              const c = l.fill ?? transparent,
                d = r.fill ?? transparent
              const channel = (i) => Math.round(255 * blend(c[i], d[i]))
              ctx.fillStyle =
                'rgba(' +
                channel(0) +
                ',' +
                channel(1) +
                ',' +
                channel(2) +
                ',' +
                blend(c[3], d[3]) +
                ')'
              ctx.fill()
            }
          }
          if (l.image === r.image) texture(r, w, h, 1)
          else {
            texture(l, w, h, 1 - t)
            texture(r, w, h, t)
          }
          if (clip) ctx.clip()
          paint(children)
          ctx.restore()
        }
      }
      if (to.overlay) {
        scene(stack.slice(0, -1))
        ctx.fillStyle = 'rgba(0,0,0,.32)'
        ctx.fillRect(0, 0, width, height)
      }
      ctx.save()
      ctx.translate(lerp(a.x, b.x), lerp(a.y, b.y))
      ctx.beginPath()
      ctx.rect(0, 0, lerp(a.w, b.w), lerp(a.h, b.h))
      ctx.clip()
      const k = lerp(a.k, b.k)
      ctx.scale(k, k)
      ctx.translate(-lerp(from.x, to.x), -lerp(from.y, to.y))
      paint(roots)
      ctx.restore()
    }
  }
  function draw(previous, action, p = 1, smart) {
    const type = action?.effect
    const direction = action?.direction
    const dx = { right: width, left: -width }[direction] ?? 0
    const dy = { bottom: height, top: -height }[direction] ?? 0
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
    ctx.clearRect(0, 0, width, height)
    if (smart) smart(p)
    else {
      if (previous && type !== 'out') {
        const d = type === 'push' ? -p : 0
        ctx.drawImage(previous, dx * d, dy * d, width, height)
      }
      ctx.save()
      if (type === 'slide' || type === 'push') ctx.translate(dx * (1 - p), dy * (1 - p))
      if (type === 'fade') ctx.globalAlpha = clamp(p, 1)
      scene()
      ctx.restore()
      if (previous && type === 'out') ctx.drawImage(previous, dx * p, dy * p, width, height)
    }
    canvas.style.visibility = publish?.(canvas) ? 'hidden' : 'visible'
  }

  function pace(a, step) {
    cancelAnimationFrame(animation)
    const duration =
      a?.effect !== 'cut' && !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? a?.seconds * 1000
        : 0
    if (!duration) {
      step(1, true)
      return
    }
    const begin = performance.now()
    function tick(now) {
      const t = clamp((now - begin) / duration, 1)
      let p = t
      if (a.easing === 'in') p = t ** 3
      if (a.easing === 'out') p = 1 - (1 - t) ** 3
      if (a.easing === 'both') p = t * t * (3 - 2 * t)
      if (a.easing === 'spring')
        p = t === 1 ? 1 : 1 - Math.exp(-7 * t) * (Math.cos(11 * t) + (7 / 11) * Math.sin(11 * t))
      step(p, t === 1)
      if (t < 1 && !abort.signal.aborted) animation = requestAnimationFrame(tick)
    }
    animation = requestAnimationFrame(tick)
  }

  function schedule() {
    clearTimeout(timer)
    if (!enabled || !ready || !automatic || moves >= 100) return
    deadline = performance.now() + automatic.remaining
    timer = setTimeout(() => {
      if (enabled && automatic) {
        const list = automatic.actions
        automatic = undefined
        run(list, true)
      }
    }, automatic.remaining)
  }
  // A snapshot can derive a timed action from a click by attaching a delay.
  const eventOf = (a) => (a.delay === undefined ? (a.trigger ?? 'click') : 'time')
  const groups = new WeakMap()
  const pending = []
  let hovered, held
  const contains = (rect, e) =>
    rect &&
    e.clientX >= rect.left &&
    e.clientX < rect.right &&
    e.clientY >= rect.top &&
    e.clientY < rect.bottom
  function groupAt(e) {
    const target = e.target.closest?.('.proto-target')
    const actions = groups.get(target)
    return actions && { actions, rect: target.getBoundingClientRect(), target }
  }
  function forEvent(group, type) {
    return group?.actions.filter((a) => eventOf(a) === type) ?? []
  }
  function enqueue(task) {
    if (!enabled) return
    if (ready) task()
    else if (pending.length < 16) pending.push(task)
  }
  function drain() {
    while (ready && enabled && pending.length) pending.shift()()
    if (ready) schedule()
  }
  function run(list, auto = false, done) {
    if (!enabled) return
    let index = 0
    function step() {
      if (index === list.length) {
        done?.()
        return
      }
      go(list[index++], auto, step)
    }
    step()
  }
  function remember(group, action) {
    group.saved = { stack: stack.map((s) => ({ ...s })), history: history.slice(), action }
  }
  function restore(group) {
    if (!group?.saved) return
    const saved = group.saved
    group.saved = undefined
    stack = saved.stack
    history.splice(0, history.length, ...saved.history)
    return saved.action
  }
  function leave() {
    const group = hovered
    if (!group) return
    hovered = undefined
    enqueue(() => {
      const previous = state()
      const reverse = restore(group)
      const actions = forEvent(group, 'leave')
      if (reverse) void display(reverse, previous, () => run(actions))
      else run(actions)
    })
  }
  listen(node, 'pointerleave', () => {
    if (!pointer) leave()
  })
  listen(node, 'pointermove', (e) => {
    if (!enabled || pointer || e.pointerType === 'touch' || e.buttons) return
    if (hovered) {
      if (
        contains(hovered.rect, e) &&
        (hovered.saved || !hovered.target.isConnected || groupAt(e)?.target === hovered.target)
      )
        return
      leave()
    }
    if (!ready) return
    const group = groupAt(e)
    if (!group) return
    const enter = forEvent(group, 'enter'),
      hover = forEvent(group, 'hover')
    if (!enter.length && !hover.length && !forEvent(group, 'leave').length) return
    hovered = group
    if (hover.length) remember(group, hover.at(-1))
    run([...enter, ...hover])
  })
  function commitTemporary() {
    const previous = state()
    restore(held)
    restore(hovered)
    hovered = held = undefined
    return previous
  }
  function activate(list) {
    if (!list.length) return
    enqueue(() => {
      const old = commitTemporary()
      go(list[0], false, () => run(list.slice(1)), old)
    })
  }
  function onKey(e) {
    if (!enabled || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
    const actions = frame().actions.filter((a) => eventOf(a) === 'key' && a.key === e.keyCode)
    if (!actions.length && e.key !== 'Backspace') return
    e.preventDefault()
    e.stopPropagation()
    activate(actions.length ? actions : [{ kind: 'back' }])
  }
  listen(node.tagName === 'MAIN' ? document : node, 'keydown', onKey)
  function controls() {
    const s = state()
    const { x, y, w, h, k, f } = layout(s)
    node.dataset.screen = f.name
    node.dataset.scroll = String(Math.round(s.y))
    back.disabled = history.length === 0 && stack.length === 1
    reset.disabled = !history.length && stack.length === 1 && s.id === start && !s.x && !s.y
    zones.replaceChildren()
    const panel = make('div', '', zones)
    Object.assign(panel.style, {
      position: 'absolute',
      overflow: 'hidden',
      left: px(x),
      top: px(y),
      width: px(w),
      height: px(h)
    })
    if (s.overlay) panel.style.pointerEvents = 'auto'
    const rows = new Map()
    f.actions.forEach((action, i) => {
      if (['key', 'time'].includes(eventOf(action))) return
      const id = action.zone ?? i
      if (!rows.has(id)) rows.set(id, [])
      rows.get(id).push(action)
    })
    for (const actions of rows.values()) {
      const a = actions.find((a) => eventOf(a) === 'click') ?? actions[0]
      const xs = [],
        ys = []
      for (let i = 0; i < a.points.length; i += 2) {
        xs.push((a.points[i] - s.x) * k)
        ys.push((a.points[i + 1] - s.y) * k)
      }
      const l = xs.reduce((a, b) => Math.min(a, b)),
        t = ys.reduce((a, b) => Math.min(a, b)),
        r = xs.reduce((a, b) => Math.max(a, b)),
        b = ys.reduce((a, b) => Math.max(a, b))
      if (r <= 0 || b <= 0 || l >= w || t >= h || l === r || t === b) continue
      const hot = make('button', 'proto-target', panel)
      hot.setAttribute('aria-label', a.label || frames[a.target].name)
      hot.dataset.action = a.kind
      hot.type = 'button'
      Object.assign(hot.style, {
        left: px(l),
        top: px(t),
        width: px(r - l),
        height: px(b - t),
        clipPath: 'polygon(' + xs.map((v, i) => px(v - l) + ' ' + px(ys[i] - t)).join(',') + ')'
      })
      groups.set(hot, actions)
      hot.onclick = (e) => {
        if (!e.detail) activate(actions.filter((a) => eventOf(a) === 'click'))
      }
    }
  }
  async function display(action, from, done) {
    ready = false
    const stamp = ++revision
    clearTimeout(timer)
    cancelAnimationFrame(animation)
    automatic = undefined
    const hashes = new Set(stack.map((s) => frames[s.id].image))
    let smart
    if (from && action?.effect === 'smart') {
      smart = smartTransition(from, state())
      if (smart) {
        for (const s of [from, state()])
          for (const layer of frames[s.id].layers) if (layer.image) hashes.add(layer.image)
      } else action = { ...action, effect: 'fade' }
    }
    for (const hash of cache.keys()) if (!hashes.has(hash)) cache.delete(hash)
    try {
      await Promise.all([...hashes].map(decoded))
    } catch {
      if (stamp === revision) node.dataset.failed = 'true'
      return
    }
    if (stamp !== revision) return
    const previous =
      !smart && action?.seconds && action.effect !== 'cut' ? document.createElement('canvas') : null
    if (previous) {
      previous.width = canvas.width
      previous.height = canvas.height
      previous.getContext('2d').drawImage(canvas, 0, 0)
    }
    if (zones.contains(document.activeElement)) node.focus({ preventScroll: true })
    zones.replaceChildren()
    pace(action, (p, end) => {
      if (!end) {
        draw(previous, action, p, smart)
        return
      }
      draw()
      ready = true
      controls()
      const timed = frame()
        .actions.filter((a) => eventOf(a) === 'time')
        .sort((a, b) => a.delay - b.delay)
      const first = timed[0]
      automatic = first && {
        actions: timed.filter((a) => a.delay === first.delay),
        remaining: (first.delay ?? 0.8) * 1000
      }
      done?.()
      drain()
    })
  }
  function scroll(x, y, action, done) {
    if (!ready) return
    const s = state(),
      f = frame()
    const ax = s.x,
      ay = s.y
    const tx = clamp(x, f.contentWidth - f.width),
      ty = clamp(y, f.contentHeight - f.height)
    if (tx === ax && ty === ay) return done?.()
    if (done) {
      clearTimeout(timer)
      ready = false
    }
    pace(action, (p, end) => {
      s.x = ax + p * (tx - ax)
      s.y = ay + p * (ty - ay)
      draw()
      controls()
      if (end && done) {
        ready = true
        done()
        drain()
      }
    })
  }
  function nextState(a, top) {
    const f = frames[a.target]
    const next = { id: a.target, x: 0, y: 0 }
    if (a.preserveScroll) {
      next.x = clamp(top.x, f.contentWidth - f.width)
      next.y = clamp(top.y, f.contentHeight - f.height)
    }
    return next
  }
  function go(a, auto = false, done, from = state()) {
    if (!enabled || (!ready && a.kind !== 'reset')) return
    moves = auto ? moves + 1 : 0
    const top = state()
    if (a.kind === 'reset') {
      held = hovered = pointer = undefined
      pending.length = 0
      history.length = 0
      stack = [{ id: start, x: 0, y: 0 }]
    } else if (a.kind === 'scroll') {
      scroll(Number(a.x), Number(a.y), a, done)
      return
    } else if (a.kind === 'close' || a.kind === 'back') {
      if (stack.length > 1) stack.pop()
      else if (a.kind === 'back' && history.length) stack = history.pop()
      else return done?.()
    } else {
      const next = nextState(a, top)
      if (a.kind === 'open') {
        if (stack.length >= 8) return done?.()
        stack.push({ ...next, overlay: true, left: a.x || 0, top: a.y || 0 })
      } else if (a.kind === 'swap') {
        stack[stack.length - 1] = { ...top, ...next }
      } else {
        history.push(stack)
        if (history.length > 64) history.shift()
        stack = [next]
      }
    }
    void display(a, from, done)
  }
  listen(node, 'click', (e) => {
    if (e.target.closest('button') || performance.now() < swipedUntil) return
    if (stack.length > 1 && frame().dismiss && !zones.contains(e.target)) go({ kind: 'close' })
    else hints()
    wake()
  })
  listen(node, 'wheel', (e) => {
    if (!enabled || !ready || e.ctrlKey) return
    e.preventDefault()
    const ratio = width / (view.getBoundingClientRect().width || width) / layout(state()).k
    scroll(state().x + e.deltaX * ratio, state().y + e.deltaY * ratio)
  })
  listen(node, 'pointerdown', (e) => {
    if (e.button !== 0 || !enabled || e.target.closest('.proto-tools')) return
    const original = contains(hovered?.rect, e) ? hovered : undefined
    const target = groupAt(e)
    const group = original?.saved ? original : target
    if (!ready && !group) return
    const r = width / (view.getBoundingClientRect().width || width) / layout(state()).k
    pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      ax: state().x,
      ay: state().y,
      r,
      drag: false,
      group,
      target
    }
    const press = forEvent(group, 'press'),
      down = forEvent(group, 'down')
    if (press.length || down.length)
      enqueue(() => {
        if (press.length) {
          held = {}
          remember(held, press.at(-1))
        }
        run([...down, ...press])
      })
  })
  listen(node, 'pointermove', (e) => {
    if (!pointer || pointer.id !== e.pointerId || !e.buttons) return
    const dx = pointer.x - e.clientX,
      dy = pointer.y - e.clientY
    if (!pointer.drag && Math.hypot(dx, dy) < 6) return
    if (!pointer.drag) {
      node.setPointerCapture(e.pointerId)
      pointer.drag = true
      const actions = forEvent(pointer.group, 'drag')
      pointer.handled = actions.length > 0
      activate(actions)
    }
    swipedUntil = performance.now() + 450
    if (!pointer.handled) scroll(pointer.ax + dx * pointer.r, pointer.ay + dy * pointer.r)
  })
  function release(e) {
    if (!pointer || e.pointerId !== pointer.id) return
    const { group, target, drag } = pointer
    pointer = undefined
    const inside = contains(group?.rect, e) && e.type === 'pointerup'
    const up = inside ? forEvent(group, 'up') : []
    const clicks = inside && !drag ? forEvent(group, 'click') : []
    if (inside && !drag && !clicks.length && group !== target)
      clicks.push(...forEvent(target, 'click'))
    if (up.length || clicks.length) {
      swipedUntil = performance.now() + 80
      activate([...up, ...clicks])
    } else if (group) {
      enqueue(() => {
        const old = state(),
          reverse = restore(held)
        held = undefined
        if (reverse) void display(reverse, old)
      })
    }
    if (!contains(hovered?.rect, e)) leave()
  }
  listen(document, 'pointerup', release)
  listen(document, 'pointercancel', release)
  void display()
  return {
    show(visible) {
      if (enabled === visible) return
      enabled = visible
      if (!visible) {
        clearTimeout(timer)
        if (automatic) automatic.remaining = Math.max(0, deadline - performance.now())
      } else drain()
    },
    remove() {
      revision++
      abort.abort()
      resize.disconnect()
      cache.clear()
      cancelAnimationFrame(animation)
      clearTimeout(timer)
      clearTimeout(hintTimer)
      clearTimeout(toolsTimer)
      node.replaceChildren()
    }
  }
}
