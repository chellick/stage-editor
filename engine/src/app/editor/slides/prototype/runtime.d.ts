import type { SlidePrototype } from '@open-pencil/scene-graph/slides'

export interface PrototypePlayer {
  remove(): void
  show(visible: boolean): void
}

export default function mountPrototype(
  node: HTMLElement,
  data: SlidePrototype,
  url: (hash: string) => string,
  publish?: (frame: HTMLCanvasElement) => boolean
): PrototypePlayer
