import type { SlideLayout } from '@open-pencil/core'

interface Labels {
  cover: string
  section: string
  comparison: string
  metric: string
  heading: string
  subtitle: string
  body: string
}

type Part = SlideLayout['layers'][number]

const ink = '#161625'
const paper = '#F7F7F2'
const violet = '#563BF2'
const lime = '#DAFE64'

/** One description for the chooser preview and the layers inserted on the canvas. */
export function slideLayouts(labels: Labels) {
  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    color: string,
    weight = 600
  ): Part {
    return { type: 'TEXT', text: value, x, y, width, height: size * 1.25, size, weight, color }
  }

  function box(x: number, y: number, width: number, height: number, color: string): Part {
    return { type: 'RECTANGLE', x, y, width, height, color }
  }

  function column(x: number, heading: string, color: string): Part[] {
    return [
      box(x, 0.32, 0.423, 0.58, color),
      text(heading, x + 0.036, 0.38, 0.35, 0.065, ink),
      text(labels.body, x + 0.036, 0.58, 0.35, 0.04, ink, 400)
    ]
  }

  return [
    {
      id: 'cover',
      name: labels.cover,
      background: violet,
      layers: [
        box(0.064, 0.1, 0.08, 0.016, lime),
        text(labels.heading, 0.06, 0.48, 0.88, 0.138, paper),
        text(labels.subtitle, 0.064, 0.735, 0.86, 0.05, paper, 400)
      ]
    },
    {
      id: 'section',
      name: labels.section,
      background: lime,
      layers: [
        text('01', 0.055, 0.045, 0.84, 0.26, ink),
        box(0.064, 0.57, 0.872, 0.006, ink),
        text(labels.section, 0.06, 0.665, 0.88, 0.105, ink)
      ]
    },
    {
      id: 'comparison',
      name: labels.comparison,
      background: paper,
      layers: [
        text(labels.comparison, 0.06, 0.075, 0.88, 0.09, ink),
        ...column(0.064, 'A', '#E4DFFF'),
        ...column(0.513, 'B', lime)
      ]
    },
    {
      id: 'metric',
      name: labels.metric,
      background: ink,
      layers: [
        text(labels.metric, 0.064, 0.095, 0.88, 0.052, paper, 500),
        text('72%', 0.048, 0.236, 0.9, 0.32, lime),
        text(labels.body, 0.064, 0.786, 0.88, 0.043, paper, 400)
      ]
    }
  ] satisfies (SlideLayout & { id: string; name: string })[]
}
