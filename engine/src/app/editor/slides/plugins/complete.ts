import type { CompletionSource } from '@codemirror/autocomplete'

import { apiKeys, slideApiKeys, stageKeys } from './surface'

const globals = ['figma', 'stage', 'console', '__html__', '__uiFiles__']
const graph = [
  'getPluginData',
  'getPluginDataKeys',
  'setPluginData',
  'appendChild',
  'insertChild',
  'findChildren',
  'findAll',
  'findOne',
  'findChild',
  'findAllWithCriteria',
  'children',
  'name',
  'id',
  'type',
  'parent',
  'width',
  'height'
]
const groups: Record<string, string[]> = {
  figma: [
    ...apiKeys,
    'ui',
    'editorType',
    'mode',
    'command',
    'pluginId',
    'clientStorage',
    'parameters',
    'apiVersion',
    'showUI',
    'closePlugin',
    'notify',
    'on',
    'off',
    'once',
    'mixed'
  ],
  stage: [...stageKeys, ...slideApiKeys],
  'stage.currentSlide': [
    ...graph,
    'isSkippedSlide',
    'fills',
    'getSlideTransition',
    'setSlideTransition'
  ],
  'figma.currentPage': [...graph, 'selection'],
  'figma.viewport': ['center', 'zoom', 'bounds', 'scrollAndZoomIntoView'],
  'figma.util': ['solidPaint', 'rgb', 'rgba', 'normalizeMarkdown', 'markdownToRichText'],
  'figma.ui': [
    'onmessage',
    'postMessage',
    'resize',
    'show',
    'hide',
    'close',
    'reposition',
    'getPosition',
    'on',
    'off'
  ],
  'figma.clientStorage': ['getAsync', 'setAsync', 'deleteAsync', 'keysAsync'],
  'figma.variables': [
    'createVariableCollection',
    'createVariable',
    'getVariableByIdAsync',
    'getVariableCollectionByIdAsync',
    'getLocalVariablesAsync',
    'getLocalVariableCollectionsAsync',
    'setBoundVariableForPaint',
    'createVariableAlias'
  ],
  'figma.parameters': ['on', 'off', 'once'],
  console: ['log', 'warn', 'error', 'info']
}
const property = new Set(
  'currentSlide currentPage command editorType mixed root viewport mode apiVersion pluginId variables parameters ui onmessage motion clientStorage util bounds center zoom id type name parent width height children fills selection isSkippedSlide'.split(
    ' '
  )
)
export const scriptCompletion: CompletionSource = (context) => {
  const token = context.matchBefore(/[$\w.]+/u)
  if (!token && !context.explicit) return null
  const text = token?.text ?? ''
  const dot = text.lastIndexOf('.')
  const owner = text.slice(0, dot)
  const fragment = text.slice(dot + 1)
  if (dot < 0 && !context.explicit && (!fragment || !globals.some((s) => s.startsWith(fragment))))
    return null
  if (dot >= 0 && !Object.hasOwn(groups, owner)) return null
  const options = dot < 0 ? globals : groups[owner]
  return {
    from: context.pos - fragment.length,
    options: options.map((label) => ({
      label,
      type: dot < 0 ? 'variable' : property.has(label) ? 'property' : 'method',
      detail: dot < 0 ? 'Stage' : owner
    })),
    validFor: /^[\w$]*$/u
  }
}
