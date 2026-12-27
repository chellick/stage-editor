/* This script is embedded in an exported presentation. It has no imports and
 * needs neither a network connection nor a local web server. */
;(() => {
  'use strict'
  const byId = (id) => document.getElementById(id)
  const slides = Array.from(document.querySelectorAll('.slide-data'), (source) => {
    const data = JSON.parse(source.textContent)
    source.remove()
    return data
  })
  const stage = byId('stage')
  const picker = byId('picker')
  const notes = byId('notes')
  const preferStill = matchMedia('(prefers-reduced-motion: reduce)')
  const ru = navigator.language.toLowerCase().startsWith('ru')
  const words = ru
    ? {
        previous: 'Назад',
        next: 'Вперёд',
        picker: 'Слайд',
        fullscreen: 'Во весь экран',
        timer: 'Остановить автоматическую смену слайдов',
        memo: 'Заметки докладчика',
        close: 'Закрыть',
        unavailable: 'Файл не поддерживается',
        play: 'Воспроизвести',
        poll: 'Опрос',
        stamps: 'Реакции',
        alignment: 'Оценка',
        prototype: 'Прототип',
        votes: 'Голосов',
        reset: 'Сбросить',
        jump: 'Перейти к слайду'
      }
    : {
        previous: 'Previous',
        next: 'Next',
        picker: 'Slide',
        fullscreen: 'Fullscreen',
        timer: 'Pause automatic slide changes',
        memo: 'Speaker notes',
        close: 'Close',
        unavailable: 'Media unsupported',
        play: 'Play',
        poll: 'Poll',
        stamps: 'Reactions',
        alignment: 'Alignment',
        prototype: 'Prototype',
        votes: 'Votes',
        reset: 'Reset',
        jump: 'Go to slide'
      }
  document.documentElement.lang = ru ? 'ru' : 'en'
  const urls = new Map()
  const answers = new Map()
  const percent = (n) => Math.round(n * 100) + '%'
  const px = (n) => n + 'px'
  function make(parent, tag, style, text) {
    const node = document.createElement(tag)
    if (style) node.className = style
    if (text !== undefined) node.textContent = text
    parent.append(node)
    return node
  }
  function label(button, word) {
    button.setAttribute('aria-label', word)
    button.title = word
  }
  for (const key of ['previous', 'next', 'picker', 'fullscreen', 'timer', 'memo', 'close'])
    label(byId(key), words[key])

  // Decode a media asset only when it first appears. Sharing a URL across slides
  // lets a copied clip retain one backing store even when the file is large.
  function decode(part) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(part)
    // Older Safari lacks Uint8Array.fromBase64 and a local file cannot load a module.
    // oxlint-disable-next-line @open-pencil/data/no-hand-rolled-base64
    const binary = atob(part)
    const bytes = new Uint8Array(binary.length)
    for (let j = 0; j < bytes.length; j++) bytes[j] = binary.charCodeAt(j)
    return bytes
  }
  function url(id) {
    if (urls.has(id)) return urls.get(id)
    const source = byId('a' + id)
    const chunks = []
    const count = Number(source.dataset.chunks)
    for (let i = 0; i < count; i++) {
      const part = i ? byId('a' + id + '-' + i) : source
      chunks.push(new Blob([decode(part.textContent)]))
      part.remove()
    }
    const result = URL.createObjectURL(new Blob(chunks, { type: source.dataset.mime }))
    urls.set(id, result)
    return result
  }

  function playClip(node, item) {
    const s = item.settings
    node.classList.add('media')
    node.style.fontSize = px(Math.max(28, Math.min(item.box.width, item.box.height) * 0.15))
    if (item.kind === 'audio' && item.poster !== undefined) make(node, 'img').src = url(item.poster)
    const media = make(node, item.kind)
    media.playsInline = true
    media.controls = s.controls
    media.muted = s.muted
    media.volume = s.volume
    media.playbackRate = s.rate
    movingStyle(node, media, item)
    media.preload = 'metadata'
    if (item.kind === 'video' && item.poster !== undefined) media.poster = url(item.poster)
    const play = make(node, 'button', 'play')
    label(play, words.play)
    let visible = false
    let frame = 0
    const begin = () =>
      Math.min(s.start, Math.max(0, (media.duration || s.duration || Infinity) - 0.01))
    const end = () => Math.min(s.end || Infinity, media.duration || s.duration || Infinity)
    function start() {
      if (!visible) return
      if (media.currentTime < begin() || media.currentTime >= end() - 0.02)
        media.currentTime = begin()
      media.play().catch(() => {
        node.dataset.playing = 'false'
      })
    }
    function check() {
      if (media.paused) return
      if (media.currentTime >= end() - 0.005) {
        if (s.loop) media.currentTime = begin()
        else {
          media.pause()
          media.currentTime = end()
          return
        }
      }
      frame = requestAnimationFrame(check)
    }
    media.onloadedmetadata = () => {
      if (s.start) media.currentTime = begin()
      media.playbackRate = s.rate
    }
    media.onseeking = () => {
      if (media.currentTime < begin()) media.currentTime = begin()
      if (media.currentTime > end()) media.currentTime = end()
    }
    media.onplay = () => {
      if (!visible) {
        media.pause()
        return
      }
      node.dataset.playing = 'true'
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(check)
    }
    media.onpause = () => {
      node.dataset.playing = 'false'
      cancelAnimationFrame(frame)
    }
    media.onended = () => {
      if (s.loop) start()
    }
    media.onerror = () => {
      if (node.isConnected) {
        play.hidden = true
        make(node, 'span', 'problem', words.unavailable)
      }
    }
    play.onclick = start
    media.onclick = () => {
      if (!s.controls) {
        if (media.paused) start()
        else media.pause()
      }
    }
    media.src = url(item.asset)
    return {
      show(yes) {
        if (visible === yes) return
        visible = yes
        if (!yes) media.pause()
        else if (s.autoplay) start()
      },
      remove() {
        visible = false
        cancelAnimationFrame(frame)
        media.pause()
        media.removeAttribute('src')
        media.load()
      }
    }
  }

  function live(node, item) {
    const data = item.activity
    const short = data.kind !== 'poll'
    const { width, height, padding, scale } = item.layout
    const surface = make(node, 'div', 'activity')
    Object.assign(surface.style, {
      width: px(width),
      height: px(height),
      padding,
      transformOrigin: '0 0',
      transform: 'scale(' + scale + ')'
    })
    const meta = make(surface, 'div', 'meta')
    make(meta, 'span', '', words[data.kind])
    const result = make(meta, 'button')
    label(result, words.reset)
    const heading = make(surface, 'h2', '', data.question)
    const length = data.question.length
    const regular = length > 43 ? 27 : 36
    const small = length > 115 ? 17 : 22
    heading.style.fontSize = px(length > 80 ? small : regular)
    const list = make(surface, 'div', 'answers' + (short ? '' : ' column'))
    if (data.kind === 'prototype') {
      result.hidden = true
      for (const to of item.destinations) {
        const button = make(list, 'button', '', words.picker + ' ' + (to + 1))
        button.onclick = () => jump(to)
      }
      return
    }
    if (!answers.has(item)) answers.set(item, { counts: data.choices.map(() => 0), chosen: -1 })
    const record = answers.get(item)
    const buttons = []
    function update() {
      const total = record.counts.reduce((sum, n) => sum + n, 0)
      result.textContent = words.votes + ' · ' + total + '  ↻'
      for (const [i, { button, bar, n }] of buttons.entries()) {
        button.setAttribute('aria-pressed', String(record.chosen === i))
        bar.style.width = percent(record.counts[i] / Math.max(1, total))
        n.textContent = total ? String(record.counts[i]) : ''
      }
    }
    result.onclick = () => {
      record.chosen = -1
      record.counts.fill(0)
      update()
    }
    for (const [index, text] of data.choices.entries()) {
      const button = make(list, 'button', '', text)
      if (!short) button.style.setProperty('--marker', item.colors[index % item.colors.length])
      const large = text.length > 2 ? 28 : 46
      const compact = text.length > 43 ? 23 : 28
      const normal = text.length > 78 ? 19 : compact
      button.style.fontSize = px(short ? large : normal)
      const bar = make(button, 'i')
      const n = make(button, 'span')
      n.hidden = bar.hidden = !data.visible
      buttons.push({ button, bar, n })
      button.onclick = () => {
        if (data.kind !== 'stamps' && record.chosen >= 0) record.counts[record.chosen]--
        record.chosen = record.chosen === index && data.kind !== 'stamps' ? -1 : index
        if (record.chosen >= 0) record.counts[record.chosen]++
        update()
      }
    }
    update()
  }

  function place(parent, item, slide) {
    const wrap = make(parent, 'div', 'layer')
    const nonImage = item.kind === 'link' ? 'a' : 'div'
    const tag = item.kind === 'image' ? 'img' : nonImage
    const node = make(wrap, tag, 'part')
    const box = item.box
    const { clip, matrix } = item
    if (clip)
      wrap.style.clipPath =
        'inset(' +
        [clip.y, slide.width - clip.x - clip.width, slide.height - clip.y - clip.height, clip.x]
          .map(px)
          .join(' ') +
        ')'
    Object.assign(node.style, {
      width: px(box.width),
      height: px(box.height),
      left: px(box.x),
      top: px(box.y),
      transform: matrix ? 'matrix(' + matrix.join(',') + ')' : '',
      borderRadius: px(item.radius || 0),
      opacity: item.opacity
    })
    let clipControl
    if (tag === 'img') {
      node.alt = ''
      node.draggable = false
      node.src = url(item.asset)
    } else if (item.kind === 'gif') {
      const gif = make(node, 'img')
      gif.alt = ''
      gif.draggable = false
      movingStyle(node, gif, item)
      gif.src = url(item.asset)
    } else if (item.kind === 'video' || item.kind === 'audio') clipControl = playClip(node, item)
    else if (item.kind === 'live') live(node, item)
    else if (item.kind === 'prototype') {
      node.style.clipPath = item.polygon
      clipControl = mountPrototype(node, item.data, (hash) => url(item.assets[hash]))
    } else if (tag === 'a') {
      label(node, item.label)
      if (typeof item.target === 'number') {
        node.href = '#' + (item.target + 1)
        node.onclick = (e) => {
          e.preventDefault()
          jump(item.target)
        }
      } else if (/^(?:https?:\/\/|mailto:)/i.test(item.target)) {
        node.href = item.target
        node.rel = 'noopener noreferrer'
        node.target = '_blank'
      }
    }
    return { wrap, groups: item.groups, clipControl }
  }

  const exact = (series, progress) =>
    series[Math.max(0, Math.min(series.length - 1, Math.round(progress * (series.length - 1))))]
  const now = () => performance.now() / 1000
  let active,
    prior,
    played = 0,
    stepStart = 0,
    shown = 0,
    started = 0,
    transition = null
  let timer = 0,
    frame = 0,
    paused = false,
    pausedAt = 0
  function page(index) {
    const slide = slides[index]
    const node = make(stage, 'section', 'slide')
    node.dataset.slide = index + 1
    node.style.width = px(slide.width)
    node.style.height = px(slide.height)
    const items = slide.items.map((item) => place(node, item, slide))
    const picture = make(node, 'img', 'sequence')
    picture.hidden = true
    picture.alt = ''
    return { node, slide, index, items, picture }
  }
  function drop(p) {
    if (!p) return
    p.node.remove()
    for (const item of p.items) item.clipControl?.remove()
  }
  function position(p, f = { x: 0, y: 0, dim: 0, opacity: 1 }) {
    const { width, height } = p.slide
    const scale = Math.min(stage.clientWidth / width, stage.clientHeight / height)
    const x = (stage.clientWidth - width * scale) / 2 + f.x * width * scale
    const y = (stage.clientHeight - height * scale) / 2 + f.y * height * scale
    Object.assign(p.node.style, {
      transform: 'translate(' + px(x) + ',' + px(y) + ') scale(' + scale + ')',
      filter: f.dim ? 'brightness(' + (1 - f.dim) + ')' : '',
      opacity: f.opacity
    })
  }
  function build(t) {
    const { items, slide } = active
    const groups = []
    let moving = false
    for (const [i, step] of slide.build.entries()) {
      const elapsed =
        i === played - 1 && stepStart && !preferStill.matches ? t - stepStart : Infinity
      if (elapsed < step.seconds) moving = true
      for (const part of step.layers) {
        const p = elapsed - part.start
        let state = { opacity: Number(part.enter === (i < played && p >= 0)) }
        if (p >= 0 && p < part.seconds) state = exact(part.frames, p / part.seconds)
        groups[part.group] = state
      }
    }
    for (const item of items) {
      if (!item.groups.length && !item.clipControl) continue
      let transform = '',
        alpha = 1
      for (const group of item.groups) {
        const f = groups[group]
        if (f) {
          if (f.matrix) transform += 'matrix(' + f.matrix.join(',') + ') '
          alpha *= f.opacity
        }
      }
      if (item.alpha !== alpha) {
        item.wrap.hidden = alpha <= 0
        item.wrap.style.opacity = alpha
        item.alpha = alpha
      }
      if (item.transform !== transform) {
        item.wrap.style.transform = transform
        item.transform = transform
      }
      item.clipControl?.show(!transition && alpha > 0)
    }
    return moving
  }
  function showSequence(sequence, t) {
    const progress = t / sequence.seconds
    const idx = sequence.loop ? progress % 1 : Math.min(1, progress)
    const src = url(exact(sequence.frames, idx))
    active.picture.hidden = false
    if (active.picture.src !== src) active.picture.src = src
    return sequence.loop || progress < 1
  }
  function draw() {
    cancelAnimationFrame(frame)
    const t = now()
    let moving
    if (transition && t - started >= transition.seconds) arrive()
    if (transition) {
      const progress = (t - started) / transition.seconds
      if (transition.preview) {
        position(active)
        prior.node.hidden = true
        showSequence(transition.preview, t - started)
      } else {
        const f = exact(transition.frames, progress)
        position(prior, f.from)
        position(active, f.to)
        prior.node.style.zIndex = f.above === 'from' ? '2' : '0'
        active.node.style.zIndex = '1'
      }
      moving = true
    } else {
      position(active)
      moving = build(t)
      if (active.slide.timeline && !preferStill.matches)
        moving = showSequence(active.slide.timeline, t - shown) || moving
    }
    if (moving) frame = requestAnimationFrame(draw)
  }
  function schedule() {
    clearTimeout(timer)
    const delay = active.slide.delay
    if (delay != null && !paused && !transition && active.index < slides.length - 1)
      timer = setTimeout(
        () => jump(active.index + 1, true),
        Math.max(0, (shown + delay - now()) * 1000)
      )
  }
  function sync() {
    picker.value = String(active.index)
    if (active.slide.notesBlocks) renderSpeakerNotes(byId('note'), active.slide.notesBlocks)
    else byId('note').textContent = active.slide.notes || ''
    byId('previous').disabled =
      active.index === 0 && played <= (active.slide.build[0]?.onClick === false ? 1 : 0)
    byId('next').disabled =
      active.index === slides.length - 1 && played >= active.slide.build.length
    byId('timer').setAttribute('aria-pressed', String(paused))
    byId('timer').textContent = paused ? '▶' : 'Ⅱ'
    stage.dataset.step = played
    stage.dataset.page = active.index + 1
  }
  function arrive(all = false) {
    drop(prior)
    prior = null
    transition = null
    active.picture.hidden = true
    active.node.style.zIndex = '1'
    shown = pausedAt = now()
    played = all ? active.slide.build.length : Number(active.slide.build[0]?.onClick === false)
    stepStart = all ? 0 : shown
    schedule()
    sync()
  }
  function jump(index, forward = false, all = false) {
    if (index < 0 || index >= slides.length) return
    clearTimeout(timer)
    drop(prior)
    prior = active
    active = page(index)
    if (prior) for (const item of prior.items) item.clipControl?.show(false)
    transition = forward && !preferStill.matches ? prior?.slide.transition : null
    played = stepStart = 0
    if (transition) {
      started = now()
      build(started)
      sync()
    } else arrive(all)
    draw()
  }
  function next() {
    if (transition) arrive()
    if (played < active.slide.build.length) {
      played++
      stepStart = now()
      sync()
      draw()
    } else if (active.index + 1 < slides.length) jump(active.index + 1, true)
    else draw()
  }
  function previous() {
    if (transition) arrive()
    if (played > Number(active.slide.build[0]?.onClick === false)) {
      played--
      stepStart = 0
      sync()
      draw()
    } else jump(active.index - 1, false, true)
  }
  function toggleNotes() {
    if (byId('memo').hidden) return
    notes.hidden = !notes.hidden
    byId('memo').setAttribute('aria-pressed', String(!notes.hidden))
    draw()
  }
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (document.documentElement.requestFullscreen)
      void document.documentElement.requestFullscreen().catch(() => undefined)
  }
  function toggleTimer() {
    paused = !paused
    if (paused) pausedAt = now()
    else shown += now() - pausedAt
    schedule()
    sync()
  }
  const IDLE_MS = 2600
  let idle = 0
  function wake() {
    document.body.classList.remove('idle')
    clearTimeout(idle)
    idle = setTimeout(() => document.body.classList.add('idle'), IDLE_MS)
  }
  for (const [index] of slides.entries())
    make(picker, 'option', '', index + 1 + ' / ' + slides.length).value = index
  picker.onchange = () => {
    jump(Number(picker.value))
    picker.blur()
  }
  byId('previous').onclick = previous
  byId('next').onclick = next
  byId('fullscreen').onclick = fullscreen
  byId('fullscreen').hidden = !document.documentElement.requestFullscreen
  byId('memo').hidden = !slides.some((slide) => slide.notes)
  byId('memo').onclick = byId('close').onclick = toggleNotes
  byId('heading').textContent = words.memo
  byId('timer').hidden = !slides.some((slide) => slide.delay != null)
  byId('timer').onclick = toggleTimer
  let origin = null
  let swipedUntil = 0
  const control = (e) => e.target.closest('button,select,a,.media,.activity,aside,.stage-prototype')
  stage.onpointerdown = (e) => {
    if (!control(e) && e.isPrimary) origin = e.clientX
  }
  stage.onpointerup = (e) => {
    if (origin !== null && e.isPrimary && !control(e) && Math.abs(e.clientX - origin) > 56) {
      swipedUntil = now() + 0.5
      if (e.clientX > origin) previous()
      else next()
    }
    origin = null
  }
  stage.onclick = (e) => {
    if (!control(e) && now() > swipedUntil) next()
  }
  stage.oncontextmenu = (e) => {
    if (!control(e)) {
      e.preventDefault()
      previous()
    }
  }
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest('select,video,audio')) return
    if (control(e) && [' ', 'Enter'].includes(e.key)) return
    const key = e.key.toLowerCase()
    if (['arrowright', 'arrowdown', 'pagedown', ' ', 'enter', 'n'].includes(key)) next()
    else if (['arrowleft', 'arrowup', 'pageup', 'backspace', 'p'].includes(key)) previous()
    else if (key === 'home') jump(0)
    else if (key === 'end') jump(slides.length - 1)
    else if (key === 'f') fullscreen()
    else if (key === 's') toggleNotes()
    else if (key === 'escape' && !notes.hidden) toggleNotes()
    else return
    wake()
    e.preventDefault()
  })
  document.addEventListener('pointermove', wake, { passive: true })
  document.addEventListener('pointerdown', wake, { passive: true })
  window.addEventListener('resize', draw)
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) for (const src of urls.values()) URL.revokeObjectURL(src)
  })
  jump(0)
  wake()
})()
