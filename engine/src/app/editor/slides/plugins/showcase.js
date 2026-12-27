// Stage media parameter sample. The file stays in the renderer.
// The VM receives only metadata and a temporary reference to the chosen clip.
figma.parameters.on('input', ({ key, query, result, parameters }) => {
  if (key === 'layout') {
    const choices = [
      { name: 'Cinema', description: 'Fill the slide', data: { full: true, radius: 0 } },
      { name: 'Gallery', description: 'Rounded corners', data: { full: false, radius: 40 } }
    ]
    result.setSuggestions(choices.filter(x => x.name.toLowerCase().includes(query.toLowerCase())))
  }
  if (key === 'caption') {
    if (query.length > 64) { result.setError('64 characters maximum'); return }
    const original = parameters.clip.name.replace(/\.[^.]+$/, '')
    result.setSuggestions([original, 'Take 01', 'Showreel'].filter(s => s.toLowerCase().includes(query.toLowerCase())))
  }
})
figma.on('run', async ({ parameters: { clip, layout, caption } }) => {
  const slide = stage.currentSlide
  const gap = layout.full ? 0 : 88
  const w = slide.width, h = slide.height
  const video = stage.placeMedia(clip, { x: gap, y: gap, width: w - gap*2, height: h - gap*2 }, slide)
  video.cornerRadius = layout.radius
  stage.setPlayback(video, { autoplay: true, loop: true, muted: true, controls: false })
  const panel = figma.createRectangle()
  panel.resize(w - 2*gap - 96, 142)
  panel.x = gap + 48
  panel.y = h - gap - 190
  panel.name = 'Caption background'
  panel.cornerRadius = 24
  panel.fills = [figma.util.solidPaint('#121416')]
  panel.opacity = 0.76
  const font = { family: 'Inter', style: 'Bold' }
  await figma.loadFontAsync(font)
  const label = figma.createText()
  label.fontName = font
  label.fontSize = Math.min(64, (panel.width - 90) / Math.max(1, caption.length * 0.68))
  label.characters = caption
  label.fills = [figma.util.solidPaint('#FFFFFF')]
  label.x = panel.x + 42
  label.y = panel.y + (panel.height - label.height)/2
  stage.animate(panel, { style:'FADE', trigger:'ON_CLICK', duration:0.35 })
  stage.animate(label, { style:'FADE', trigger:'WITH_PREVIOUS', duration:0.35 })
  figma.currentPage.selection = [video]
  figma.closePlugin('✓ ' + clip.name + ' · ' + caption)
})
